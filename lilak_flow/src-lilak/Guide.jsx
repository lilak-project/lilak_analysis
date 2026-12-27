import { isValidElement, useEffect, useMemo, useState } from 'react'
import { tr, currentLang } from 'lilak-ui/i18n.jsx'
import { loadFile, saveFile, checkPaths, searchCheck, fixOutDir, classDoc, guideEdits, saveGuideEdit } from './api.js'
import { openBrowse } from 'racklist'
import Icon from 'lilak-ui/icons.jsx'
import { IC_ROW } from 'racklist/iconsize.js'
import { applyGuide, isOff, fromFile } from './rows.js'
import { withEnv } from './layout.js'
import { useEnv, useLocked, toggleLock, isLocked, setStale } from './toolstate.js'
import { bytes } from './FileInfo.jsx'
import { RackX, Ico, iconed } from 'racklist/iconbutton.jsx'

/**
 * The guide: a file's run, its input and its output set one box at a time, each step saying what
 * it is for; Confirm writes them into the file (the Run card's guide does all three in a row, the
 * Input File and Output File cards' their own). A step is { key, title, body(), check? }; the steps
 * of a part follow from what was chosen (search or write the input files). Other classes' guides
 * can follow the same shape later.
 */

const pad4 = (n) => String(n).padStart(4, '0')
const listOf = (s) => String(s || '').split(/[\s,]+/).map((x) => x.trim()).filter(Boolean)
/** RunIDRange "a, b" (pairs) → every run in it; RunIDList "1, 2, 5" → those. */
export const runsOf = (d, env) => {
  const n = (x) => parseInt(withEnv(x, env), 10)
  if (d.runKind === 'list') return listOf(d.list).map(n).filter((x) => !Number.isNaN(x))
  if (d.runKind === 'range') {
    const v = listOf(d.range).map(n), out = []
    for (let i = 0; i + 1 < v.length; i += 2) for (let r = v[i]; r <= v[i + 1] && out.length < 2000; r += 1) out.push(r)
    return out
  }
  return Number.isNaN(n(d.run)) ? [] : [n(d.run)]
}

/** The file's LKRun lines (on ones only) as the guide's starting values. */
function draftOf(rows) {
  const on = rows.filter((r) => r.kind === 'parameter' && r.group === 'LKRun' && !isOff(r))
  const one = (n) => on.find((r) => r.name === n)?.value ?? ''
  const all = (n) => on.filter((r) => r.name === n).map((r) => String(r.value ?? ''))
  const [search = '', how = ''] = String(one('SearchRun')).split(/\s+/)
  // lilak/run: how many events a Run goes through (0 = all of them).
  const n = rows.find((r) => r.kind === 'parameter' && r.group === 'lilak' && r.name === 'run' && !isOff(r))?.value
  return {
    events: n && String(n).trim() !== '0' ? String(n).trim() : '', allEvents: !n || String(n).trim() === '0',
    recursive: how === 'recursive',
    name: one('Name'), mode: all('InputFile').length && !search ? 'direct' : 'search',
    tag: !search || search === 'mfm' ? 'mfm' : 'root', rootTag: search && search !== 'mfm' ? search : '',
    paths: all('InputPath').length ? all('InputPath') : [''], files: all('InputFile').length ? all('InputFile') : [''],
    runKind: one('RunIDRange') ? 'range' : one('RunIDList') ? 'list' : 'one',
    run: one('RunID'), list: one('RunIDList'), range: one('RunIDRange'),
    outTag: one('Tag'), outPath: one('OutputPath'),
    // A task that reads its own file (ATNPFlatDriftElectronTask/InputFileName): what it reads wins over LKRun's.
    taskIn: rows.filter((r) => r.kind === 'parameter' && r.group !== 'LKRun' && /^Input(File)?Name$|^InputFile$/.test(r.name) && !isOff(r) && String(r.value ?? '').trim())
      .map((r) => [`${r.group}/${r.name}`, String(r.value).trim()]),
  }
}

/** What the guide writes: { set, off } for applyGuide, for the parts it went through. */
export function changesOf(d, parts) {
  const set = {}, off = []
  if (parts.includes('run')) { set['LKRun/Name'] = [d.name]; set['lilak/run'] = [d.allEvents ? '0' : String(d.events).trim()] }
  if (parts.includes('input')) {
    if (d.mode === 'search') {
      set['LKRun/SearchRun'] = [`${d.tag === 'mfm' ? 'mfm' : d.rootTag.trim()}${d.recursive ? ' recursive' : ''}`]
      set['LKRun/InputPath'] = d.paths.filter((p) => p.trim())
      off.push('LKRun/InputFile')
      if (d.runKind === 'one') { set['LKRun/RunID'] = [d.run]; off.push('LKRun/RunIDList', 'LKRun/RunIDRange') }
      if (d.runKind === 'list') { set['LKRun/RunIDList'] = [listOf(d.list).join(', ')]; off.push('LKRun/RunIDRange') }
      if (d.runKind === 'range') { set['LKRun/RunIDRange'] = [listOf(d.range).join(', ')]; off.push('LKRun/RunIDList') }
    } else {
      set['LKRun/InputFile'] = d.files.filter((p) => p.trim())
      off.push('LKRun/SearchRun', 'LKRun/InputPath')
    }
  }
  if (parts.includes('output')) { set['LKRun/Tag'] = [d.outTag]; set['LKRun/OutputPath'] = [d.outPath] }
  return { set, off }
}

/** One path box (or, `many`, a list of them) with a Browse button: the rack's browsing tab opens
 *  beside, at the box's folder (a relative one from this file's), and what is picked there comes back
 *  into the box (`pickInto(i, path)`, which sees the guide as it is then). */
function Paths({ id, list, set, pickInto, want, many, api, title }) {
  const put = (i, v) => set(list.map((x, j) => (j === i ? v : x)))
  const browse = async (i, from) => {
    let start = ''
    try { start = (await checkPaths(id, { dirs: [list[i] || '.'] })).dirs[0].full } catch { /* the first allowed folder */ }
    openBrowse(api, { title: `${tr('av_g_browse')} · ${title}`, want, start: want === 'file' && list[i] ? start.replace(/\/[^/]*$/, '') : start,
      onPick: (v) => pickInto(i, v), from })
  }
  return (<>
    {list.map((p, i) => (
      <div key={i} className="av-g-line">
        <input className="rl-in av-g-in" value={p} placeholder={want === 'dir' ? '/path/to/folder' : '/path/to/file.root'} onChange={(e) => put(i, e.target.value)} />
        <button type="button" className="rl-btn" disabled={!api?.openEdit} onClick={(e) => browse(i, e.currentTarget)}><Icon name="folder" size={IC_ROW} /> {tr('av_g_browse')}</button>
        {many && list.length > 1 && <RackX onClick={() => set(list.filter((_, j) => j !== i))} />}
      </div>
    ))}
    {many && <button type="button" className="rl-btn" onClick={() => set([...list, ''])}>+ {tr(want === 'dir' ? 'av_g_add_path' : 'av_g_add_file')}</button>}
  </>)
}

const Choice = ({ value, set, options }) => (
  <div className="av-g-line">{options.map(([v, label]) => (
    <button key={v} type="button" className={`rl-btn${value === v ? ' on' : ''}`} onClick={() => set(v)}>{label}</button>
  ))}</div>
)

/** A check a step runs when it comes up (and again on its button): what it found, good or not. */
function useCheck(run, deps) {
  const [got, setGot] = useState(null)
  const again = () => { setGot({ busy: true }); run().then(setGot).catch((e) => setGot({ error: e.message })) }
  useEffect(again, deps)   // eslint-disable-line react-hooks/exhaustive-deps
  return [got, again]
}

/** Below the folders too or not (LKRun/SearchRun <tag> recursive): LILAK looks right inside each InputPath, or at every depth. */
const Recursive = ({ d, put }) => (<>
  <Choice value={d.recursive ? 'yes' : 'no'} set={(v) => put({ recursive: v === 'yes' })} options={[['no', tr('av_g_rec_here')], ['yes', tr('av_g_rec_deep')]]} />
  <div className="av-say">{tr(d.recursive ? 'av_g_rec_deep_say' : 'av_g_rec_here_say')}</div>
</>)

/** The tasks that read a file of their own: that, not what LKRun gives, is the input. */
const TaskInputs = ({ d }) => (d.taskIn.length ? (<>
  <div className="av-say">{tr('av_g_taskin_say')}</div>
  <div className="av-g-files">{d.taskIn.map(([k, v]) => <div key={k}>{k}  <b>{v}</b></div>)}</div>
</>) : null)

function SearchCheck({ id, d, env, put }) {
  const runs = runsOf(d, env)
  const [moved, setMoved] = useState(null)   // { at, n }: a folder whose runs were found below it
  const [got, again] = useCheck(() => searchCheck(id, { tag: d.tag === 'mfm' ? 'mfm' : d.rootTag, paths: d.paths, runs, name: withEnv(d.name, env), recursive: d.recursive }), [d.paths.join('\n'), d.recursive])
  // Found below a folder only (LILAK, not recursive, looks right inside each InputPath): searching below is turned on, and checked again.
  useEffect(() => {
    const deeper = Object.entries(got?.deeper || {})
    if (!deeper.length || d.recursive) return
    setMoved({ at: deeper.map(([at]) => at).join(', '), n: deeper.reduce((a, [, ss]) => a + ss.length, 0) })
    put({ recursive: true })
  }, [got])   // eslint-disable-line react-hooks/exhaustive-deps
  if (!got || got.busy) return <div className="av-say">{tr('av_g_checking')}</div>
  if (got.error) return <div className="av-say bad">{got.error}</div>
  const n = Object.values(got.runs).reduce((a, fs) => a + fs.length, 0)
  return (<>
    {/* The folders looked in, each there or not. */}
    <div className="av-g-files">{got.dirs.map((x) => (
      <div key={x.path} className={x.exists ? '' : 'bad'}><Ico name={x.exists ? 'search' : 'x'} />{' '}{x.path}{x.exists ? '' : ` · ${tr('av_dir_none')}`}</div>
    ))}</div>
    <div className={`av-say ${n ? 'ok' : 'bad'}`}>{iconed(n ? tr('av_g_found', n, runs.length) : tr('av_g_found_none'))}</div>
    <div className="av-g-files">{Object.entries(got.runs).slice(0, 50).flatMap(([r, fs]) => (fs.length ? fs : [null]).map((f, i) => (
      <div key={`${r}${i}`} className={f ? '' : 'bad'}>{`run ${r}: `}{f || iconed(tr('av_g_found_none'))}</div>
    )))}</div>
    {d.recursive && n > 0 && <div className="av-say">{tr('av_g_rec_check')}</div>}
    {moved && <div className="av-g-deeper"><div className="av-say">{tr('av_g_deeper_rec', moved.at, moved.n)}</div></div>}
    <button type="button" className="rl-btn" onClick={again}>{tr('av_g_check_again')}</button>
  </>)
}

function FileCheck({ id, files }) {
  const [got, again] = useCheck(() => checkPaths(id, { files: files.filter((f) => f.trim()) }), [])
  if (!got || got.busy) return <div className="av-say">{tr('av_g_checking')}</div>
  if (got.error) return <div className="av-say bad">{got.error}</div>
  return (<>
    {got.files.map((f) => <div key={f.path} className={`av-say ${f.exists ? 'ok' : 'bad'}`}><Ico name={f.exists ? 'check' : 'x'} />{' '}{f.full}{f.exists ? ` · ${bytes(f.size)}` : ` · ${tr('av_file_none')}`}</div>)}
    <button type="button" className="rl-btn" onClick={again}>{tr('av_g_check_again')}</button>
  </>)
}

function OutDirCheck({ id, path }) {
  const [to, setTo] = useState('')
  const [said, setSaid] = useState('')
  const [got, again] = useCheck(() => checkPaths(id, { dirs: [path || '.'] }), [path])
  const fix = (what) => fixOutDir(id, { path: path || '.', ...what }).then(() => { setSaid(''); again() }).catch((e) => setSaid(e.message))
  if (!got || got.busy) return <div className="av-say">{tr('av_g_checking')}</div>
  if (got.error) return <div className="av-say bad">{got.error}</div>
  const dir = got.dirs[0]
  return (<>
    <div className={`av-say ${dir.exists ? 'ok' : 'bad'}`}><Ico name={dir.exists ? 'check' : 'x'} />{' '}{dir.full} · {dir.exists ? tr('av_dir_ok') : tr('av_dir_none')}</div>
    {!dir.exists && (<>
      <div className="av-say">{tr('av_g_outdir_what')}</div>
      <div className="av-g-line">
        <button type="button" className="rl-btn" onClick={() => fix({ make: true })}>{tr('av_dir_make')}</button>
        <span className="av-sub">{tr('av_dir_or')}</span>
        <input className="rl-in av-g-in" value={to} placeholder={tr('av_dir_link_to')} onChange={(e) => setTo(e.target.value)} />
        <button type="button" className="rl-btn" disabled={!to.trim()} onClick={() => fix({ link: to.trim() })}>{tr('av_dir_link')}</button>
      </div>
      <div className="av-say">{tr('av_g_outdir_back')}</div>
    </>)}
    {said && <div className="av-say bad">{said}</div>}
  </>)
}

function OutFileCheck({ id, file }) {
  const [got, again] = useCheck(() => checkPaths(id, { files: [file] }), [file])
  if (!got || got.busy) return <div className="av-say">{tr('av_g_checking')}</div>
  if (got.error) return <div className="av-say bad">{got.error}</div>
  const f = got.files[0]
  return (<>
    <div className="av-say">{f.full}</div>
    {f.exists
      ? <div className="av-say bad">{tr('av_g_outfile_there', new Date(f.mtime * 1000).toLocaleString(), bytes(f.size))}</div>
      : <div className="av-say ok">{tr('av_g_outfile_new')}</div>}
    <button type="button" className="rl-btn" onClick={again}>{tr('av_g_check_again')}</button>
  </>)
}

/** The steps of each part, for what has been chosen so far. */
function stepsOf(part, d, put, id, env, api) {
  const pathsSet = (k) => (v) => put({ [k]: v })
  // What the browsing tab picked, into box i of list k, of the guide as it is when it comes back.
  const into = (k) => (i, v) => put((x) => ({ [k]: x[k].map((y, j) => (j === i ? v : y)) }))
  const run = { key: 'name', part: 'run', title: tr('av_g_name'), say: tr('av_g_name_say'),
    body: <input className="rl-in av-g-in" autoFocus value={d.name} placeholder="atomx" onChange={(e) => put({ name: e.target.value })} />,
    ok: !!d.name.trim() }
  const mode = { key: 'mode', part: 'input', title: tr('av_g_mode'), say: tr('av_g_mode_say'),
    body: (<><Choice value={d.mode} set={(v) => put({ mode: v })} options={[['search', tr('av_g_mode_search')], ['direct', tr('av_g_mode_direct')]]} /><TaskInputs d={d} /></>), ok: true }
  const search = [
    { key: 'tag', part: 'input', title: tr('av_g_tag'), say: d.tag === 'mfm' ? tr('av_g_tag_mfm') : tr('av_g_tag_root', withEnv(d.name, env) || 'Name'),
      body: (<>
        <Choice value={d.tag} set={(v) => put({ tag: v })} options={[['mfm', 'mfm'], ['root', tr('av_g_tag_rootpick')]]} />
        {d.tag === 'root' && <input className="rl-in av-g-in" value={d.rootTag} placeholder="conv" onChange={(e) => put({ rootTag: e.target.value })} />}
      </>), ok: d.tag === 'mfm' || !!d.rootTag.trim() },
    { key: 'paths', part: 'input', title: tr('av_g_paths'), say: tr('av_g_paths_say'),
      body: (<>
        <Paths id={id} api={api} title={tr('av_g_paths')} list={d.paths} set={pathsSet('paths')} pickInto={into('paths')} want="dir" many />
        <Recursive d={d} put={put} />
      </>), ok: d.paths.some((p) => p.trim()) },
    { key: 'runs', part: 'input', title: tr('av_g_runs'), say: tr('av_g_runs_say'),
      body: (<>
        <Choice value={d.runKind} set={(v) => put({ runKind: v })} options={[['one', tr('av_g_run_one')], ['list', 'RunIDList'], ['range', 'RunIDRange']]} />
        {d.runKind === 'one' && <input className="rl-in av-g-in" value={d.run} placeholder="421" onChange={(e) => put({ run: e.target.value })} />}
        {d.runKind === 'list' && <input className="rl-in av-g-in" value={d.list} placeholder="421, 422, 425" onChange={(e) => put({ list: e.target.value })} />}
        {d.runKind === 'range' && <input className="rl-in av-g-in" value={d.range} placeholder="421, 430" onChange={(e) => put({ range: e.target.value })} />}
        <div className="av-say">{tr(`av_g_run_${d.runKind}_say`)}{runsOf(d, env).length > 1 ? ` (${tr('av_g_runs_n', runsOf(d, env).length)})` : ''}</div>
      </>), ok: runsOf(d, env).length > 0 },
    { key: 'found', part: 'input', title: tr('av_g_found_title'), say: tr('av_g_found_say'),
      body: (<><SearchCheck id={id} d={d} env={env} put={put} /><TaskInputs d={d} /></>), ok: true },
  ]
  const direct = [
    { key: 'files', part: 'input', title: tr('av_g_files'), say: tr('av_g_files_say'),
      body: (<><Paths id={id} api={api} title={tr('av_g_files')} list={d.files} set={pathsSet('files')} pickInto={into('files')} want="file" many /><TaskInputs d={d} /></>), ok: d.files.some((p) => p.trim()) || d.taskIn.length > 0 },
    { key: 'filecheck', part: 'input', title: tr('av_g_found_title'), say: tr('av_g_filecheck_say'),
      body: <FileCheck id={id} files={d.files} />, ok: true },
  ]
  const outFile = `${d.outPath || '.'}/${withEnv(d.name, env)}_${pad4(runsOf(d, env)[0] ?? 0)}.${d.outTag}.root`
  const output = [
    { key: 'outtag', part: 'output', title: tr('av_g_outtag'), say: tr('av_g_outtag_say'),
      body: <input className="rl-in av-g-in" value={d.outTag} placeholder="conv" onChange={(e) => put({ outTag: e.target.value })} />, ok: !!d.outTag.trim() },
    { key: 'outpath', part: 'output', title: tr('av_g_outpath'), say: tr('av_g_outpath_say'),
      body: <Paths id={id} api={api} title={tr('av_g_outpath')} list={[d.outPath]} set={(v) => put({ outPath: v[0] })} pickInto={(i, v) => put({ outPath: v })} want="dir" />, ok: true },
    { key: 'outdir', part: 'output', title: tr('av_g_outdir'), say: tr('av_g_outdir_say'), body: <OutDirCheck id={id} path={d.outPath} />, ok: true },
    { key: 'outfile', part: 'output', title: tr('av_g_outfile'), say: tr('av_g_outfile_say'), body: <OutFileCheck id={id} file={outFile} />, ok: true },
  ]
  const events = { key: 'events', part: 'run', title: tr('av_g_events'), say: tr('av_g_events_say'),
    body: (<>
      <Choice value={d.allEvents ? 'all' : 'some'} set={(v) => put({ allEvents: v === 'all' })} options={[['all', tr('av_g_events_all')], ['some', tr('av_g_events_some')]]} />
      {!d.allEvents && <input className="rl-in av-g-in" type="number" min="1" value={d.events} placeholder="100" onChange={(e) => put({ events: e.target.value })} />}
    </>), ok: d.allEvents || parseInt(d.events, 10) > 0 }
  if (part === 'run') return [run, events]
  if (part === 'input') return [mode, ...(d.mode === 'search' ? search : direct)]
  return output
}

/* A task's (or detector's) guide, `which` = `cls:<Class>`: drawn from LILAK's own description of the
 * class (meta/docs/<Class>.json, made by `lilak make_meta` from the parameters its Init declares), so it
 * follows the source, with what was fixed in the portal laid over it (main.py GUIDE_EDITS). A step says
 * what the class is for, then one per parameter: its box (or its choices) right under its name, what it
 * means below. The guide-writing rules (both languages, choices with words, number limits) are in
 * LILAK's own guide-writing note; every text here may be a plain string or { ko, en }. */

/** A text in the page's language, or (all) every language it has, one under the other. */
const isLang = (x) => !!x && typeof x === 'object' && !Array.isArray(x) && !isValidElement(x)
export const txt = (x, lang = currentLang()) => (isLang(x) ? x[lang] || x.en || x.ko || '' : x || '')
export function T({ x, all }) {
  if (!isLang(x) || !all) return <>{txt(x)}</>
  return <>{Object.entries(x).filter(([, v]) => v).map(([l, v]) => <div key={l} className="av-g-lang"><b>{l}</b> {v}</div>)}</>
}
/** Choices as [{ value, label }]: from "a|b", ["a", …] or [{ value, label }]; a bool's are true/false. */
const choicesOf = (c) => (Array.isArray(c) ? c : String(c || '').split('|')).map((x) => (x && typeof x === 'object' ? { value: String(x.value ?? ''), label: x.label } : { value: String(x).trim() }))
  .filter((x) => x.value !== '')
const num = (v) => (v === '' || v == null || Number.isNaN(Number(v)) ? null : Number(v))
/** Whether a value keeps inside a parameter's limits (min, max: numbers or none). */
export const inRange = (v, min, max) => {
  if (min == null && max == null) return true
  const n = num(String(v).trim())
  return n !== null && (min == null || n >= min) && (max == null || n <= max)
}

function clsDraft(rows, doc) {
  const pars = (doc.params || []).map((p) => {
    const on = rows.filter((r) => r.kind === 'parameter' && `${r.group}/${r.name}` === p.name && !isOff(r))
    const was = on.length ? String(on[0].value ?? '') : null
    return { name: p.name, comment: p.comment || '', hint: p.hint || null, optional: p.optional !== false, images: p.images || null,
      def: String(p.value ?? ''), was, value: was ?? String(p.value ?? '') }
  })
  return { cls: doc.class, brief: doc.brief || '', doc: doc.doc || '', images: doc.images || null, pars }
}
/** What the guide writes: a value it changed (or one it must have), never a default nobody touched. */
export function clsChanges(d) {
  const set = {}
  for (const p of d.pars) {
    const v = String(p.value)
    if (p.was !== null ? v !== p.was : (v.trim() && v !== p.def) || (!p.optional && v.trim())) set[p.name] = [v]
  }
  return { set, off: [] }
}
/** A parameter's box: its choices one under the other (words, the value beside), else a box for its
 *  kind; a button for the default; red when a number leaves its limits. `o`: the portal's fixes. */
function ParBox({ p, put, id, api, o = {}, all }) {
  const h = p.hint || {}
  const choices = o.choices ? choicesOf(o.choices) : h.input === 'choice' && h.choices?.length ? choicesOf(h.choices)
    : h.input === 'bool' ? [{ value: 'true', label: { ko: '켜기 (true)', en: 'on (true)' } }, { value: 'false', label: { ko: '끄기 (false)', en: 'off (false)' } }] : null
  const min = num(o.min ?? h.min), max = num(o.max ?? h.max)
  const bad = !inRange(p.value, min, max)
  const set = (value) => put({ value })
  const box = choices ? (
    <div className="av-g-choices">{choices.map((c) => (
      <button key={c.value} type="button" className={`rl-btn${String(p.value) === c.value ? ' on' : ''}`} onClick={() => set(c.value)}>
        <T x={c.label || c.value} all={all} />{c.label && <code>{c.value}</code>}{c.value === p.def && <span className="av-g-def">{tr('av_g_par_default')}</span>}</button>
    ))}</div>
  ) : h.input === 'dir' || h.input === 'file'
    ? <Paths id={id} api={api} title={p.name} list={[p.value]} set={(v) => set(v[0])} pickInto={(i, v) => set(v)} want={h.input} />
    : <input className={`rl-in av-g-in${bad ? ' av-g-bad' : ''}`} type={h.input === 'number' || min != null || max != null ? 'number' : 'text'}
      min={min ?? undefined} max={max ?? undefined} value={p.value} placeholder={p.def} onChange={(e) => set(e.target.value)} />
  return (<>
    {box}
    <div className="av-g-line">
      {!choices && <button type="button" className="rl-btn" disabled={String(p.value) === p.def} onClick={() => set(p.def)}>{tr('av_g_par_to_default')}</button>}
      <span className="av-say">{tr('av_g_par_default')}: <code>{p.def || '—'}</code>{p.was !== null ? ` · ${tr('av_g_par_now')}: ${p.was || '—'}` : ''}
        {(min != null || max != null) && ` · ${tr('av_g_par_range', min ?? '…', max ?? '…')}`}</span>
    </div>
    {bad && <div className="av-say bad">{tr('av_g_par_out', min ?? '…', max ?? '…')}</div>}
  </>)
}
function clsSteps(d, put, id, api, ov = {}, all = false) {
  const putPar = (i) => (patch) => put((x) => ({ pars: x.pars.map((q, j) => (j === i ? { ...q, ...patch } : q)) }))
  const about = { key: 'about', part: 'about', title: d.cls, say: d.brief, images: d.images,
    body: <div className="av-g-doc"><T x={ov[`cls:${d.cls}:about`]?.doc || d.doc} all={all} />{!txt(d.doc) && !ov[`cls:${d.cls}:about`]?.doc && tr('av_g_cls_nodoc')}</div>, ok: true }
  return [about, ...d.pars.map((p, i) => {
    const o = ov[`cls:${d.cls}:${p.name}`] || {}
    const min = num(o.min ?? p.hint?.min), max = num(o.max ?? p.hint?.max)
    return {
      key: `p${i}`, part: p.name.split('/')[0], partLabel: p.name.split('/')[0], title: p.name, say: p.comment || '', below: true, images: p.images,
      core: !!(o.core ?? p.hint?.core),
      body: <ParBox p={p} put={putPar(i)} id={id} api={api} o={o} all={all} />,
      ok: inRange(p.value, min, max) && (p.optional || !!String(p.value).trim()),
    }
  })]
}

/** A step's text fixed here, in place, in both languages: its title, what it says, a class's longer
 *  doc, pictures, and for a parameter its choices (a line each: value | 한국어 | English) and limits.
 *  Saved over the source's; all left empty, the step goes back to the source's. */
const both = (x) => (isLang(x) ? x : { ko: x || '', en: x || '' })
function GuideEdit({ sid, step, o, about, par, close }) {
  const t = both(o?.title), s = both(o?.say), dc = both(o?.doc)
  const [f, setF] = useState({ title_ko: o?.title ? t.ko : '', title_en: o?.title ? t.en : '', say_ko: o?.say ? s.ko : '', say_en: o?.say ? s.en : '',
    doc_ko: o?.doc ? dc.ko : '', doc_en: o?.doc ? dc.en : '',
    choices: (o?.choices || []).map((c) => (typeof c === 'object' ? [c.value, both(c.label).ko, both(c.label).en] : [c]).filter((x, i) => i === 0 || x).join(' | ')).join('\n'),
    min: o?.min ?? '', max: o?.max ?? '', images: (o?.images || []).join('\n'), core: !!o?.core })
  const [err, setErr] = useState('')
  const pair = (k) => (f[`${k}_ko`].trim() || f[`${k}_en`].trim() ? { ko: f[`${k}_ko`], en: f[`${k}_en`] } : '')
  const what = () => ({
    title: pair('title'), say: pair('say'), doc: pair('doc'),
    choices: f.choices.split('\n').map((l) => l.split('|').map((x) => x.trim())).filter((x) => x[0])
      .map(([value, ko, en]) => (ko || en ? { value, label: { ko: ko || en, en: en || ko } } : { value })),
    min: f.min, max: f.max, images: f.images.split('\n').map((x) => x.trim()).filter(Boolean), core: par && f.core,
  })
  const save = (w) => saveGuideEdit({ key: sid, ...w }).then(close).catch((e) => setErr(e.message))
  const box = (k, label, ph = '', rows = 1) => (
    <label className="av-g-edrow"><span>{label}</span>
      {rows > 1 ? <textarea className="rl-in" rows={rows} value={f[k]} placeholder={ph} onChange={(e) => setF({ ...f, [k]: e.target.value })} />
        : <input className="rl-in" value={f[k]} placeholder={ph} onChange={(e) => setF({ ...f, [k]: e.target.value })} />}</label>)
  const lang = (k, rows) => (<>{box(`${k}_ko`, `${tr(`av_ge_${k}`)} · ko`, k === 'title' ? txt(step.srcTitle) : '', rows)}{box(`${k}_en`, `${tr(`av_ge_${k}`)} · en`, k === 'title' ? txt(step.srcTitle) : '', rows)}</>)
  return (
    <div className="av-g-edit">
      {lang('title')}
      {lang('say', 3)}
      {about && lang('doc', 5)}
      {par && box('choices', tr('av_ge_choices'), tr('av_ge_choices_ph'), 4)}
      {par && <div className="av-g-edrow"><span>{tr('av_ge_range')}</span><div className="av-g-line">
        <input className="rl-in" type="number" value={f.min} placeholder="min" onChange={(e) => setF({ ...f, min: e.target.value })} />
        <input className="rl-in" type="number" value={f.max} placeholder="max" onChange={(e) => setF({ ...f, max: e.target.value })} /></div></div>}
      {par && <label className="av-g-edrow"><span>{tr('av_ge_core')}</span><span><input type="checkbox" checked={f.core} onChange={(e) => setF({ ...f, core: e.target.checked })} /> {tr('av_ge_core_hint')}</span></label>}
      {box('images', tr('av_ge_images'), tr('av_ge_images_ph'), 2)}
      <div className="av-g-edfoot">
        <button type="button" className="rl-btn rl-go" onClick={() => save(what())}>{tr('av_ge_save')}</button>
        <button type="button" className="rl-btn" onClick={close}>{tr('av_ge_cancel')}</button>
        {o && <button type="button" className="rl-btn" onClick={() => save({})}>{tr('av_ge_reset')}</button>}
        {err && <span className="av-say bad">{err}</span>}
      </div>
    </div>
  )
}

/** A step's pictures (the source's or the portal's): a link or a path the page can load. */
export const Pics = ({ list }) => (list?.length ? <div className="av-g-pics">{list.map((u) => <img key={u} src={u} alt="" loading="lazy" />)}</div> : null)

/** Every step fixed in the portal: what to carry into LILAK's source (or the board's guide) some day. */
function GuideEditList({ ov }) {
  const ks = Object.keys(ov).sort()
  if (!ks.length) return <div className="av-say">{tr('av_ge_none')}</div>
  const show = (x) => (x && typeof x === 'object' ? Object.entries(x).map(([l, v]) => `${l}: ${v}`).join(' · ') : x)
  return (
    <div className="av-g-edlist">{ks.map((k) => (
      <div key={k} className="av-g-edli">
        <code>{k}</code> <span className="av-say">{ov[k].by} · {String(ov[k].at || '').slice(0, 16).replace('T', ' ')}</span>
        {['title', 'say', 'doc'].filter((x) => ov[k][x]).map((x) => <div key={x}><b>{tr(`av_ge_${x}`)}</b>: {show(ov[k][x])}</div>)}
        {ov[k].choices && <div><b>{tr('av_ge_choices')}</b>: {ov[k].choices.map((c) => (typeof c === 'object' ? `${c.value}${c.label ? ` (${show(c.label)})` : ''}` : c)).join(' | ')}</div>}
        {(ov[k].min != null || ov[k].max != null) && <div><b>{tr('av_ge_range')}</b>: {ov[k].min ?? '…'} – {ov[k].max ?? '…'}</div>}
        {ov[k].core && <div><b>{tr('av_ge_core')}</b></div>}
        {ov[k].images && <div><b>{tr('av_ge_images')}</b>: {ov[k].images.join(', ')}</div>}
      </div>
    ))}</div>
  )
}

/** Each open guide's values and step, by `which|id`, across its pane coming and going. */
const kept = new Map()
/** A guide opened anew (its button pressed) starts from the file as it is, not from what an earlier one left. */
export function freshGuide(which, id) {
  kept.delete(`${which}|${id}`)
  window.dispatchEvent(new CustomEvent('lilak_flow:guide-fresh', { detail: { key: `${which}|${id}` } }))   // one open now starts over
}

const PARTS = { run: ['run', 'input', 'output'], inputfile: ['input'], outputfile: ['output'] }

/** The guide for file `id` from card `which` (run, inputfile, outputfile), in an editor pane. */
export default function Guide({ id, which, api }) {
  const cls = which.startsWith('cls:') ? which.slice(4) : ''
  const parts = PARTS[which] || ['run']
  const env = useEnv(id)
  const locked = useLocked(id)
  // Kept outside the pane: a tab not in sight is taken down (the browsing tab beside it, picking),
  // and what is picked there still lands here.
  const key = `${which}|${id}`
  const [d, showD] = useState(() => kept.get(key)?.d || null)
  const [at, showAt] = useState(() => kept.get(key)?.at || 0)
  const setD = (f) => { const nd = typeof f === 'function' ? f(kept.get(key)?.d ?? null) : f; kept.set(key, { ...kept.get(key), d: nd }); showD(nd) }
  const setAt = (n) => { kept.set(key, { ...kept.get(key), at: n }); showAt(n) }
  const [said, setSaid] = useState('')
  const [done, setDone] = useState(false)
  const [ov, setOv] = useState({})          // the portal's fixes, by step
  const [editing, setEditing] = useState(false)
  const [listing, setListing] = useState(false)
  const [all, setAll] = useState(false)      // every language a text has, not only the page's
  const [full, setFull] = useState(false)    // every parameter, not only the key ones (the fast track)
  useEffect(() => {
    const get = () => guideEdits().then(setOv).catch(() => {})
    get(); window.addEventListener('lilak_flow:guide-edits', get)
    return () => window.removeEventListener('lilak_flow:guide-edits', get)
  }, [])
  const read = () => Promise.all([loadFile(id), cls ? classDoc(cls) : null])
    .then(([f, doc]) => { const rows = fromFile(f.rows || []); setD(cls ? clsDraft(rows, doc) : draftOf(rows)); setAt(0); setSaid(''); setDone(false) })
    .catch((e) => setSaid(e.message))
  useEffect(() => { if (!kept.get(key)?.d) read() }, [key])   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const on = (e) => { if (e.detail?.key === key) read() }
    window.addEventListener('lilak_flow:guide-fresh', on)
    return () => window.removeEventListener('lilak_flow:guide-fresh', on)
  }, [key])   // eslint-disable-line react-hooks/exhaustive-deps
  const put = (patch) => setD((x) => ({ ...x, ...(typeof patch === 'function' ? patch(x) : patch) }))
  const sid = (s) => (cls ? `cls:${cls.split('/')[0]}:${s.key === 'about' ? 'about' : s.title.replace(cls + '/', cls.split('/')[0] + '/')}` : `guide:${s.key}`)
  const steps = useMemo(() => (!d ? [] : cls ? clsSteps(d, put, id, api, ov, all) : parts.flatMap((p) => stepsOf(p, d, put, id, env, api)))
    .map((s) => {
      const o = ov[sid(s)]
      return { ...s, sid: sid(s), o, srcTitle: s.title, srcSay: s.say, title: o?.title || s.title, say: o?.say || s.say, images: o?.images || s.images }
    }), [d, env, ov, all])   // eslint-disable-line react-hooks/exhaustive-deps
  // The fast track: a class with key parameters marked shows only those (and what it is) until asked for all.
  const hasCore = steps.some((s) => s.core)
  const shown = cls && hasCore && !full ? steps.filter((s) => s.key === 'about' || s.core) : steps
  if (!d) return <div className="av-say">{said || tr('av_loading')}</div>
  const step = shown[Math.min(at, shown.length - 1)]
  const last = at >= shown.length - 1
  // Confirm writes even into a locked file: the lock is let go for this one write and put back after
  // (once the open editor has saved it, or at once when the file was written straight).
  const confirm = () => {
    const { set, off } = cls ? clsChanges(d) : changesOf(d, parts)
    const was = locked
    if (was) toggleLock(id)
    const relock = () => {
      if (!was) return
      let done = false
      const back = () => { if (!done) { done = true; window.removeEventListener('lilak_flow:saved', saved); if (!isLocked(id)) toggleLock(id) } }
      const saved = (e) => { if (e.detail?.id === id) back() }
      window.addEventListener('lilak_flow:saved', saved)
      setTimeout(back, 3000)
    }
    const detail = { id, fn: (rows) => applyGuide(rows, set, off), reply: (msg) => {
      setSaid(msg || ''); setDone(!msg); relock()
      // Written: the guide is done, its tab goes (and what it held with it).
      if (!msg) { kept.delete(key); api?.closeEdit?.(`guide:${which}:${id}`) }
    } }
    window.dispatchEvent(new CustomEvent('lilak_flow:apply', { detail }))
    if (!detail.heard) {
      // No board of this file open to take it: written to the file straight (marked changed, Init to check).
      loadFile(id).then((f) => saveFile(id, f.version, { rows: applyGuide(f.rows, set, off) }))
        .then((r) => { if (r?.conflict) throw new Error(tr('av_changed_under')); setStale(id, true); detail.reply('') })
        .catch((e) => detail.reply(e.message))
    }
  }
  return (
    <div className="av-guide">
      <div className="av-g-trail">{shown.map((s, i) => (
        <button key={s.key} type="button" className={`av-g-dot${i === at ? ' on' : ''}${i < at ? ' past' : ''}${s.ok ? '' : ' bad'}`} title={txt(s.title)}
          onClick={() => setAt(i)}>{i === 0 || shown[i - 1].part !== s.part ? <b>{s.partLabel || tr(`av_g_part_${s.part}`)}</b> : null}{i + 1}</button>
      ))}</div>
      {/* Back / Next / Confirm first, under the trail: they stay put whatever height the step has. */}
      <div className="av-g-foot">
        <button type="button" className="rl-btn" disabled={at === 0} onClick={() => setAt(at - 1)}>{iconed(tr('av_g_back'))}</button>
        {/* Next, or on the last step Confirm in its place: Back never moves, nothing stands after them. */}
        {!last && <button type="button" className="rl-btn rl-go rl-swap" disabled={!step.ok} onClick={() => setAt(at + 1)}>{iconed(tr('av_g_next'))}</button>}
        {/* Not greyed out when a step still wants filling: pressed, it goes to that step and says so. */}
        {last && <button type="button" className="rl-btn rl-go rl-swap" onClick={() => {
          // A step still wanting filling, shown or (off the fast track) not: the full list opens on it.
          const bad = steps.findIndex((s) => !s.ok), there = bad >= 0 ? shown.indexOf(steps[bad]) : -1
          if (bad < 0) confirm()
          else { if (there < 0) setFull(true); setAt(there < 0 ? bad : there); setSaid(tr('av_g_fill', (there < 0 ? bad : there) + 1, txt(steps[bad].title))) }
        }}>{tr('av_g_confirm')}</button>}
        {done && <span className="av-say ok">{tr('av_g_done')}</span>}
        {said && <span className="av-say bad">{said}</span>}
        <span className="rl-sp" />
        {cls && hasCore && <button type="button" className={`rl-btn${!full ? ' on' : ''}`} title={tr('av_g_fast_hint')}
          onClick={() => { setFull(!full); setAt(0) }}>{full ? tr('av_g_fast') : tr('av_g_fast_on', shown.length - 1, steps.length - 1)}</button>}
        <button type="button" className={`rl-btn${all ? ' on' : ''}`} title={tr('av_g_all_lang_hint')} onClick={() => setAll(!all)}>{tr('av_g_all_lang')}</button>
        <button type="button" className={`rl-btn${listing ? ' on' : ''}`} title={tr('av_ge_list_hint')} onClick={() => setListing(!listing)}>{tr('av_ge_list', Object.keys(ov).length)}</button>
      </div>
      {listing && <GuideEditList ov={ov} />}
      <div className="av-g-step">
        <div className="av-g-title">{at + 1}. <T x={step.title} all={all} />
          {step.o && <span className="av-g-fixed" title={`${step.o.by} · ${step.o.at}`}>{tr('av_ge_fixed')}</span>}
          <button type="button" className={`rl-btn av-g-edbtn${editing ? ' on' : ''}`} onClick={() => setEditing(!editing)}>Edit</button></div>
        {editing && <GuideEdit key={step.sid} sid={step.sid} step={step} o={step.o} about={step.key === 'about'} par={!!cls && step.key !== 'about'} close={() => setEditing(false)} />}
        {/* A parameter: its box right under its name, what it means below; else what it is, then the body. */}
        {!step.below && <div className="av-g-say"><T x={step.say} all={all} /></div>}
        {!step.below && <Pics list={step.images} />}
        <div className="av-g-body" key={step.key}>{step.body}</div>
        {step.below && step.say && <div className="av-g-say"><T x={step.say} all={all} /></div>}
        {step.below && <Pics list={step.images} />}
      </div>
    </div>
  )
}
