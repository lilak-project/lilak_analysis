/**
 * The pure half of "> LILAK" (toss.js): the file's text and its place. No imports, so
 * `node tosstext.check.mjs` checks it.
 */
export const TEMPLATE = 'lilak:atomx/macros_simulation/run_digi.mac'
export const KEEP = 'ATNPFlatDriftElectronTask'

/** Where a run's file goes in lilak flow's nptool_runner root: the run's whole project path as
 *  folders (setA/demo and setB/demo are two places), the folder's last name and the run in the name. */
export function tossPlace(project, run) {
  const folder = String(project).split('/').filter(Boolean).join('/')
  const name = `${folder.split('/').pop()}_${String(run).padStart(4, '0')}_drift`
  return { folder, name, id: `nptool_runner:${folder}/${name}.mac` }
}

/** The template's text for this run: its tasks down to KEEP, its includes dropped (Mapping none instead; the file lives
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
    // The folder toss.js makes beside the file (servers' templates differ: data_reco on one, data on another).
    if (/^LKRun\/OutputPath\b/.test(t)) { out.push('LKRun/OutputPath  data_reco  # beside this file, made with it'); continue }
    if (/^#\s*LKRun\/OutputPath\b/.test(t)) continue
    if (/^ATNPFlatDriftElectronTask\/TreeName\b/.test(t)) out.push(`ATNPFlatDriftElectronTask/InputFileName  ${output}`)
    out.push(ln)
  }
  // Removed tasks' trailing comment block is harmless; collapse blank runs.
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd() + '\n'
}

