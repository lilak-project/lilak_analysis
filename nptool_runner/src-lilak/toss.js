/**
 * Send to LILAK: a flat run's output becomes a lilak flow parameter file that reads it.
 * The file starts from LILAK's ATOMX digitization macro (TEMPLATE) with only its
 * ATNPFlatDriftElectronTask kept (its InputFileName set to this run's output), and is made
 * in lilak flow's nptool_runner root, under <project folder>/, then opened there.
 * The person's own write, through lilak flow's page API with their token (as racklist's
 * addReference): nptool runner itself never writes into lilak flow.
 */
import { authHeaders, linkProject } from 'racklist'

// ponytail: one template (ATOMX); a flat file of another detector needs its own task and template.
import { TEMPLATE, tossText, tossPlace } from './tosstext.js'
const flowBase = () => `/pp/lilak_flow/${linkProject('lilak_flow') || 'flows'}`

async function ask(path, init) {
  const r = await fetch(`${flowBase()}/api/flow/${path}`, { ...init,
    headers: { ...authHeaders(), ...(init?.body ? { 'Content-Type': 'application/json' } : {}) } })
  const body = await r.json().catch(() => ({}))
  return { status: r.status, ok: r.ok, body }
}

/** Make (or find) the file for this run and open it in lilak flow. `open(id, label)` shows it. */
export async function sendToLilak(r, open) {
  const { folder, name, id } = tossPlace(r.project, r.run)   // its record's whole path as folders
  const t = await ask(`file?id=${encodeURIComponent(TEMPLATE)}`)
  if (!t.ok) throw new Error(t.body.detail || `lilak flow: ${t.status}`)
  const made = await ask('new', { method: 'POST', body: JSON.stringify({ root: 'nptool_runner', project: 'nptool_runner', folder, name,
    text: tossText(t.body.text, { output: r.output_path, run: r.run, label: r.label, project: r.project }) }) })
  if (!made.ok && made.status !== 409) throw new Error(made.body.detail || `lilak flow: ${made.status}`)   // 409: made before, open it
  // Its output folder (LKRun/OutputPath data_reco, beside the file): made now, or the run has nowhere to write.
  await ask('outdir', { method: 'POST', body: JSON.stringify({ id, path: 'data_reco', make: true }) })   // 409: there already
  open(made.ok ? made.body.id : id, `${name}.mac`)
  return made.ok ? made.body.id : id
}

/** Opening it, on this screen: inside the portal the cover switches to lilak flow and opens the file
 *  (its `lilak:open` message); on a page of its own, this page goes to lilak flow's page at that file. */
export function goFlow(id) {
  const proj = linkProject('lilak_flow') || 'flows'
  if (window.parent !== window) window.parent.postMessage({ type: 'lilak:open', svc: 'lilak_flow', proj, id }, window.location.origin)
  else window.location.href = `${flowBase()}/flows/${encodeURIComponent(id)}`
}
