// nptool runner's own API: the scripts are the records, so the list is not rackstore's.
import { PORTAL_BASE, authHeaders, linkProject } from 'racklist'
import { currentLang } from 'lilak-ui/i18n.jsx'

async function ask(path, init) {
  const url = `${PORTAL_BASE}/api/np/${path}`
  const r = await fetch(`${url}${url.includes('?') ? '&' : '?'}lang=${currentLang()}`, { ...init,
    headers: { ...authHeaders(), 'X-Lang': currentLang(), ...(init?.body ? { 'Content-Type': 'application/json' } : {}) } })
  const body = await r.json().catch(() => ({}))
  if (!r.ok && r.status !== 409) throw new Error(body.detail || `${r.status}`)
  return { status: r.status, body }
}
const q = (o) => Object.entries(o).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&')

export const loadItems = async () => (await ask('items')).body
/** Only what the page may change goes back: a script's tags and note, and the starred run records. */
export async function saveItems(next, doc) {
  const scripts = (next.scripts || []).map((s) => ({ id: s.id, tags: s.tags || [], note: s.note || '', linked: s.linked }))
  const { status, body } = await ask('items', { method: 'PUT', body: JSON.stringify({ version: doc.version, scripts, record_favs: next.settings?.record_favs || [] }) })
  return status === 409 ? { conflict: true, doc: body } : { doc: body }
}

export const loadInput = async (id, which) => (await ask(`file?${q({ id, which })}`)).body
/** { file } saved, or { conflict, file } with the file as it is on disk now. */
export async function saveInput(id, which, version, text) {
  const { status, body } = await ask('file', { method: 'PUT', body: JSON.stringify({ id, which, version, text }) })
  return status === 409 ? { conflict: true, file: body } : { file: body }
}

export const startRun = async (what) => (await ask('exec', { method: 'POST', body: JSON.stringify(what) })).body
export const runState = async (rid) => (await ask(`exec/${rid}`)).body
export const stopRun = async (rid) => (await ask(`exec/${rid}/stop`, { method: 'POST' })).body
export const listExecs = async () => (await ask('execs')).body
export const listRuns = async (project = '') => (await ask(`runs${project ? `?${q({ project })}` : ''}`)).body
export const runConfig = async (project, run) => (await ask(`config?${q({ project, run })}`)).body

/** The portal's data viewer on a .root file (its linked project, or its default one). */
export const viewerHref = (path) =>
  `${PORTAL_BASE.replace(/\/pp\/.*$/, '')}/pp/data_viewer/${linkProject('data_viewer') || 'data_viewer'}/?file=${encodeURIComponent(path)}`
