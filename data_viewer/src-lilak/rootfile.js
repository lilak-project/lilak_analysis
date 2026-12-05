/**
 * A .root on the host, opened by JSROOT through byte ranges (backend GET /api/root):
 * JSROOT asks for blocks [pos, size, pos, size, …]; they go out as one Range header per ≤ BATCH
 * blocks, and the answer — one range (206 + Content-Range) or several (multipart/byteranges,
 * which the server sorts and merges) — is cut back into the blocks asked for.
 */
import { PORTAL_BASE, authHeaders } from 'racklist/portal.js'
import { currentLang } from 'lilak-ui/i18n.jsx'

const BATCH = 100       // blocks per request: keeps the Range header ~3 KB, well under the server's header limit
const q = (path) => `?path=${encodeURIComponent(path)}`
export const rootUrl = (path) => `${PORTAL_BASE}/api/root${q(path)}`

async function failed(r) {
  const b = await r.json().catch(() => ({}))
  return new Error(b.detail || `${r.status}`)
}

/** Each part of a 206 → { start, end (inclusive), at (offset of its bytes in buf) }. */
export function parts(buf, type, single) {
  if (single) {
    const m = /bytes (\d+)-(\d+)/.exec(single)
    return [{ start: +m[1], end: +m[2], at: 0 }]
  }
  const bytes = new Uint8Array(buf)
  const text = new TextDecoder('latin1')
  const out = []
  let p = 0
  for (;;) {
    // the next part's headers end at a blank line; its Content-Range says how long its bytes are
    let h = -1
    for (let i = p; i + 3 < bytes.length; i++) {
      if (bytes[i] === 13 && bytes[i + 1] === 10 && bytes[i + 2] === 13 && bytes[i + 3] === 10) { h = i; break }
    }
    if (h < 0) break
    const m = /content-range:\s*bytes (\d+)-(\d+)/i.exec(text.decode(bytes.subarray(p, h)))
    if (!m) break
    const start = +m[1], end = +m[2]
    out.push({ start, end, at: h + 4 })
    p = h + 4 + (end - start + 1)
  }
  if (!out.length) throw new Error(`no parts in ${type}`)
  return out
}

/** The blocks asked for, as DataViews, from one answer. */
export function cut(buf, got, place) {
  const views = []
  for (let k = 0; k < place.length; k += 2) {
    const pos = place[k], size = place[k + 1]
    const pt = got.find((x) => x.start <= pos && pos + size - 1 <= x.end)
    if (!pt) throw new Error(`range ${pos}+${size} missing from the answer`)
    views.push(new DataView(buf, pt.at + pos - pt.start, size))
  }
  return views
}

export async function openRoot(path) {
  const { openFile, FileProxy } = await import('jsroot')

  class RangeProxy extends FileProxy {
    async openFile() {
      const r = await fetch(`${PORTAL_BASE}/api/root/info${q(path)}`, { headers: { ...authHeaders(), 'X-Lang': currentLang() } })
      if (!r.ok) throw await failed(r)
      this.info = await r.json()
      return true
    }

    getFileName() { return this.info.name }
    getFileSize() { return this.info.size }

    async readBuffers(place) {
      const all = []
      for (let i = 0; i < place.length; i += 2 * BATCH) all.push(this.batch(place.slice(i, i + 2 * BATCH)))
      return (await Promise.all(all)).flat()
    }

    async batch(place) {
      const ranges = []
      for (let k = 0; k < place.length; k += 2) ranges.push(`${place[k]}-${place[k] + place[k + 1] - 1}`)
      const r = await fetch(rootUrl(path), { headers: { ...authHeaders(), 'X-Lang': currentLang(), Range: `bytes=${ranges.join(',')}` } })
      if (!r.ok) throw await failed(r)
      const buf = await r.arrayBuffer()
      const type = r.headers.get('content-type') || ''
      const got = r.status === 200 ? [{ start: 0, end: buf.byteLength - 1, at: 0 }]      // the whole file: no Range
        : parts(buf, type, type.startsWith('multipart/') ? null : r.headers.get('content-range'))
      return cut(buf, got, place)
    }
  }

  return openFile(new RangeProxy())
}
