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
const TEMPLATE = 'lilak:atomx/macros_simulation/run_digi.mac'
const KEEP = 'ATNPFlatDriftElectronTask'
const flowBase = () => `/pp/lilak_flow/${linkProject('lilak_flow') || 'flows'}`

async function ask(path, init) {
  const r = await fetch(`${flowBase()}/api/flow/${path}`, { ...init,
    headers: { ...authHeaders(), ...(init?.body ? { 'Content-Type': 'application/json' } : {}) } })
  const body = await r.json().catch(() => ({}))
  return { status: r.status, ok: r.ok, body }
}

/** The template's text for this run: its tasks down to KEEP, includes made absolute (the file lives
 *  elsewhere), the run's output as input, the run's number as LILAK's. Exported for its check. */
export function tossText(text, { output, run, label, project }) {
  const tasks = new Set()
  const out = [`# from nptool runner: ${project} run ${run} (${label}), made from ${TEMPLATE}`, '']
  for (const ln of text.split('\n')) {
    const t = ln.trim()
    const add = t.match(/^lilak\/add\s+(\S+)/)
    if (add && /Task$/.test(add[1]) && add[1] !== KEEP) { tasks.add(add[1]); continue }
    const grp = t.match(/^([A-Za-z]\w*)\//)
    if (grp && tasks.has(grp[1])) continue
    if (/^#?\s*ATNPFlatDriftElectronTask\/InputFileName\b/.test(t)) continue
    // The template's includes (config_atomx.mac: the electronics mapping) are not needed: the drift
    // fills geometry pads (RequireMappedPad false), and LKMicromegas takes Mapping none (LILAK 2026-12-03).
    if (/^\s*</.test(ln)) continue
    if (/^lilak\/add\s+AToMX\b/.test(t)) { out.push(ln, 'atomx/Mapping  none  # no electronics mapping: geometry pads only (RequireMappedPad false)'); continue }
    if (/^ATNPFlatDriftElectronTask\/RequireMappedPad\b/.test(t)) { out.push('ATNPFlatDriftElectronTask/RequireMappedPad  false  # with Mapping none, true would drop every pad'); continue }
    if (/^LKRun\/RunID\b/.test(t)) { out.push(`LKRun/RunID  ${run}  # nptool run`); continue }
    if (/^#\s*LKRun\/RunID\b/.test(t)) continue
    if (/^LKRun\/Tag\b/.test(t)) { out.push('LKRun/Tag  drift  # tag'); continue }
    if (/^ATNPFlatDriftElectronTask\/TreeName\b/.test(t)) out.push(`ATNPFlatDriftElectronTask/InputFileName  ${output}`)
    out.push(ln)
  }
  // Removed tasks' trailing comment block is harmless; collapse blank runs.
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd() + '\n'
}

/** Make (or find) the file for this run and open it in lilak flow. `open(id, label)` shows it. */
export async function sendToLilak(r, open) {
  const folder = r.project.split('/').pop()        // one folder a run record, in lilak flow's nptool_runner root
  const name = `${r.project.split('/').pop()}_${String(r.run).padStart(4, '0')}_drift`
  const id = `nptool_runner:${folder}/${name}.mac`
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
