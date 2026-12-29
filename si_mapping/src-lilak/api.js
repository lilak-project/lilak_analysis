import { PORTAL_BASE, authHeaders } from 'racklist'

async function ask(path, body) {
  const r = await fetch(`${PORTAL_BASE}/api/${path}`, body
    ? { method: 'POST', headers: { ...authHeaders(), 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
    : { headers: authHeaders() })
  if (!r.ok) throw new Error((await r.json().catch(() => null))?.detail || `${path} → ${r.status}`)
  return r
}
const json = (...a) => ask(...a).then((r) => r.json())
export const build = (mapping) => json('build', { mapping })
export const found = () => json('found')
export const make = (body) => json('new', body)
/** A mapping's own tab, for api.openTab. */
export const boardTab = (m) => ({ id: `flow:${m.id}`, kind: 'view', view: 'flow', who: m.id, label: m.name })
export async function zip(m) {
  const url = URL.createObjectURL(await (await ask(`zip?id=${encodeURIComponent(m.id)}`)).blob())
  const a = document.createElement('a')
  a.href = url
  a.download = `mapping_${m.name}.zip`
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
