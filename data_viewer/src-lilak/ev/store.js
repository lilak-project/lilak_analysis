/**
 * The event viewer's state, one per page: the file, which event, what it holds, the pad picked,
 * which layers show, and the sum kept while accumulating. Panels read it with useEv(); the
 * server is data viewer's /api/ev (event_server.C, LILAK's own reading of the file).
 */
import { useSyncExternalStore } from 'react'
import { PORTAL_BASE, authHeaders } from 'racklist/portal.js'

const seen = new Set()
let st = {
  path: '', info: null, n: 0, ev: null, pad: null, padData: null, error: '', busy: false,
  layers: { raw: true, shaped: true, sim: true, hits: true, clusters: true, tracks: true },
  accumulate: false, acc: null,          // acc: { [padID]: [z, x, sum of max, events] }
  value: 'max',                          // what a pad's colour says: max or sum
}
const set = (patch) => { st = { ...st, ...patch }; seen.forEach((f) => f()) }
export const useEv = () => useSyncExternalStore((f) => { seen.add(f); return () => seen.delete(f) }, () => st)
export const evNow = () => st

async function ask(what, params) {
  const q = new URLSearchParams({ path: st.path, ...params })
  const r = await fetch(`${PORTAL_BASE}/api/ev/${what}?${q}`, { headers: authHeaders() })
  const body = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(body.detail || `${r.status}`)
  return body
}

// The next event asked for while one is on its way: only the last one counts.
let asking = 0
const cache = new Map()                  // n → event, a few kept (back and forth is instant)

export async function open(path) {
  cache.clear(); asking++                   // another file: nothing of the last one's
  set({ path, info: null, ev: null, pad: null, padData: null, error: '', acc: null })
  try {
    const info = await ask('info')
    set({ info })
    await go(0)
  } catch (e) { set({ error: e.message }) }
}

export async function go(n) {
  const total = st.info?.entries || 0
  if (!total) return
  n = Math.max(0, Math.min(total - 1, Math.round(n)))
  const mine = ++asking
  set({ busy: true, n })
  try {
    const ev = cache.get(n) || await ask('event', { n })
    cache.set(n, ev)
    if (cache.size > 40) cache.delete(cache.keys().next().value)
    if (mine !== asking) return
    let acc = st.acc
    if (st.accumulate) {
      acc = { ...(acc || {}) }
      for (const [id, z, x, max, , sum] of ev.pads) {
        const a = acc[id] || [z, x, 0, 0, 0]
        acc[id] = [z, x, a[2] + max, a[3] + 1, a[4] + sum]
      }
    }
    set({ ev, acc, busy: false, error: '' })
    if (st.pad != null) pickPad(st.pad)
    // The next one is fetched ahead: going on is instant.
    if (n + 1 < total && !cache.has(n + 1)) ask('event', { n: n + 1 }).then((e) => cache.set(n + 1, e)).catch(() => {})
  } catch (e) { if (mine === asking) set({ error: e.message, busy: false }) }
}

export async function pickPad(id) {
  set({ pad: id })
  if (id == null) { set({ padData: null }); return }
  if (!st.ev?.pads.some((p) => p[0] === id)) { set({ padData: { id, empty: true } }); return }
  try { set({ padData: await ask('pad', { n: st.n, id }) }) } catch (e) { set({ padData: { id, error: e.message } }) }
}

export const setLayer = (k, on) => set({ layers: { ...st.layers, [k]: on } })
export const setValue = (v) => set({ value: v })
export function setAccumulate(on) {
  set({ accumulate: on, acc: on ? null : null })
  if (on) go(st.n)                       // the event in sight is the first one counted
}
