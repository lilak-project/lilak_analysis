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

/** The run's nptool output as LILAK's search: <InputPath>/<Name>_<RunID>.<tag>.root (atomx_34Ar_0021.flat.root),
 *  or null when the name is not of that shape. */
export function searchOf(output) {
  const m = /^(.*)\/([^/]+)_(\d+)\.([^./]+)\.root$/.exec(String(output || ''))
  return m ? { path: m[1], name: m[2], run: parseInt(m[3], 10), tag: m[4] } : null
}

/** The template's text for this run: every task it has kept (the template decides them), no includes (the
 *  file lives elsewhere; Mapping none in their place), the run's output found by LKRun/SearchRun (LILAK hands a
 *  file without its event tree to the task), the run's number as LILAK's. With `search` false, or an output not
 *  named as LILAK searches, it goes in as the task's InputFileName instead. Exported for its check. */
export function tossText(text, { output, run, label, project, template = TEMPLATE, search = true }) {
  const out = [`# from nptool runner: ${project} run ${run} (${label}), made from ${template}`, '']
  const s = search ? searchOf(output) : null
  const runLines = s
    ? [`LKRun/Name  ${s.name}  # nptool's file <Name>_<RunID>.${s.tag}.root`, `LKRun/RunID  ${s.run}  # nptool run`,
      `LKRun/SearchRun  ${s.tag}`, `LKRun/InputPath  ${s.path}`]
    : [`LKRun/RunID  ${run}  # nptool run`]
  let put = false
  for (const ln of text.split('\n')) {
    const t = ln.trim()
    if (/^#?\s*ATNPFlatDriftElectronTask\/InputFileName\b/.test(t)) continue
    if (/^\s*</.test(ln)) continue   // includes (config_atomx.mac): Mapping none below instead
    if (/^#?\s*LKRun\/(RunID|SearchRun|InputPath|InputFile)\b/.test(t) || (s && /^#?\s*LKRun\/Name\b/.test(t))) {
      if (!put && /^LKRun\/(Name|RunID)\b/.test(t)) { out.push(...runLines); put = true }
      continue
    }
    // The drift fills geometry pads (RequireMappedPad false) and LKMicromegas takes Mapping none (LILAK 2026-12-03).
    if (/^ATNPFlatDriftElectronTask\/RequireMappedPad\b/.test(t)) { out.push('ATNPFlatDriftElectronTask/RequireMappedPad  false  # with Mapping none, true would drop every pad'); continue }
    if (/^LKRun\/Tag\b/.test(t)) { out.push('LKRun/Tag  drift  # tag'); continue }
    // The folder NewFile makes beside the file (servers' templates differ: data_reco on one, data on another).
    if (/^LKRun\/OutputPath\b/.test(t)) { out.push('LKRun/OutputPath  data_reco  # beside this file, made with it'); continue }
    if (/^#\s*LKRun\/OutputPath\b/.test(t)) continue
    if (!s && /^ATNPFlatDriftElectronTask\/TreeName\b/.test(t)) out.push(`ATNPFlatDriftElectronTask/InputFileName  ${output}`)
    out.push(ln)
  }
  if (!put) out.push('', ...runLines)
  if (/^lilak\/add\s+AToMX\b/m.test(text)) out.push('', 'atomx/Mapping  none  # no electronics mapping: geometry pads only (RequireMappedPad false)')
  // Blank runs collapsed.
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
