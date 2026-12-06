/**
 * The pure half of nptool runner's "> LILAK" (toss.jsx): the file's text and its place. No imports,
 * so `node tosstext.check.mjs` checks it.
 */
export const TEMPLATE = 'lilak:atomx/macros_simulation/run_digi.mac'

/** The run's detector, for the template last picked for it: the project folder's first word (atomx of atomx_12C). */
export const kindOf = (project) => String(project || '').split('/').filter(Boolean).pop()?.split('_')[0].toLowerCase() || ''

/** Where a run's file goes in lilak flow's nptool_runner root: the run's whole project path as
 *  folders (setA/demo and setB/demo are two places), the folder's last name and the run in the name. */
export function tossPlace(project, run) {
  const folder = String(project).split('/').filter(Boolean).join('/')
  const name = `${folder.split('/').pop()}_${String(run).padStart(4, '0')}_drift`
  return { folder, name, id: `nptool_runner:${folder}/${name}.mac` }
}

/** The template's text for this run: every task it has kept (the template decides them), its includes by absolute path (Mapping none after them; the file lives
 *  elsewhere), the run's output as input, the run's number as LILAK's. Exported for its check. */
export function tossText(text, { output, run, label, project, template = TEMPLATE, includes = {} }) {
  const out = [`# from nptool runner: ${project} run ${run} (${label}), made from ${template}`, '']
  for (const ln of text.split('\n')) {
    const t = ln.trim()
    if (/^#?\s*ATNPFlatDriftElectronTask\/InputFileName\b/.test(t)) continue
    // The template's includes (config_atomx.mac: the detector's pads and binning) by their absolute path, as
    // lilak flow found them beside the template (`includes`: value → path); one not found is left out.
    const inc = ln.match(/^\s*<(\S+)\s+(\S+)/)
    if (inc) { if (includes[inc[2]]) out.push(`# ${inc[2]}, beside ${template}:`, `<${inc[1]}  ${includes[inc[2]]}`); continue }
    // The drift fills geometry pads (RequireMappedPad false) and LKMicromegas takes Mapping none (LILAK
    // 2026-12-03): set at the end, after any include's Mapping (LILAK keeps the last one given).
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
  // Blank runs collapsed.
  if (/^lilak\/add\s+AToMX\b/m.test(text)) out.push('', 'atomx/Mapping  none  # no electronics mapping: geometry pads only (RequireMappedPad false); last, so it wins over an include\'s')
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd() + '\n'
}


/** Any file's input set to one file: LKRun/InputFile (a SearchRun beside it would make LILAK refuse both, so it goes to a comment). */
export function withInput(text, path) {
  let put = false
  const out = []
  for (const ln of text.split('\n')) {
    const t = ln.trim()
    if (/^LKRun\/SearchRun\b/.test(t)) { out.push(`# ${ln}  # an InputFile is set instead`); continue }
    if (/^#?\s*LKRun\/InputFile\b/.test(t)) { if (!put) { out.push(`LKRun/InputFile  ${path}`); put = true } continue }
    out.push(ln)
  }
  if (!put) {
    const at = out.findIndex((l) => /^\s*LKRun\//.test(l))
    out.splice(at < 0 ? out.length : at + 1, 0, `LKRun/InputFile  ${path}`)
  }
  return out.join('\n')
}
