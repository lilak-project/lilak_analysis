import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { tr } from 'lilak-ui/i18n.jsx'
import { load, save } from 'racklist'
import { knownPlaces, HIDDEN, loadItems, loadFile, saveFile, newFile, fixOutDir } from './api.js'
import { tossText, tossPlace, kindOf, withInput, searchOf, TEMPLATE } from './tosstext.js'
import { Ico } from 'racklist/iconbutton.jsx'

// Roots that are a project of their own (the rest of a project is under lilak's tree).
const OWN_ROOT = new Set(['workspace', 'nptool_runner'])
const LAST = (kind) => `lilak_flow.new.from.${kind || 'any'}`

/** One dialog for every new file (+new, and a run sent from nptool runner): where it goes (project,
 *  folder, name), what it starts from (LKRun's template, a few lines, or a favourite file of this list)
 *  and its input (none, one file, or — once LILAK takes it — a search by RunID). A run from nptool runner
 *  (`toss`) comes in filled: its project folder, its name, the favourite last used for its detector, its
 *  output as the input. Chips and lists, not a native menu (a closed <select> eats the next click in the
 *  portal's frame). */
function Form({ title, preset, withTemplate, toss, onDone }) {
  const kind = toss ? kindOf(toss.project) : ''
  const place = toss ? tossPlace(toss.project, toss.run) : null
  // The experiments' projects; LILAK's own and its shared ones (common, examples) are not offered
  // (one a file being copied came from stays, so its copy can go beside it).
  const [favs, setFavs] = useState(null)
  const [, setTick] = useState(0)
  useEffect(() => {
    if (!withTemplate) return
    loadItems().then((d) => { setFavs((d.flows || []).filter((f) => (f.tags || []).includes('favorite') && /\.mac$/.test(f.id)).map((f) => f.id)); setTick((n) => n + 1) },
      () => setFavs([]))
  }, [withTemplate])
  const places = new Map(knownPlaces())
  const projects = [...places.keys()].filter((p) => !HIDDEN.has(p) || p === preset?.project).sort((a, b) => (b === 'workspace') - (a === 'workspace') || a.localeCompare(b))
  const [project, setProject] = useState(toss ? 'nptool_runner' : preset?.project || projects[0] || '')
  const [folder, setFolder] = useState(place?.folder || preset?.folder || 'macros')
  const [name, setName] = useState(place?.name || preset?.name || '')
  // From: 'template' (LKRun's), 'blank' (a few lines) or a favourite's id.
  const [from, setFrom] = useState(() => (toss ? load(LAST(kind), '') || TEMPLATE : 'template'))
  // none · file · search (a run from nptool runner: LKRun/SearchRun finds its output; +new: not yet)
  const [input, setInput] = useState(toss ? (searchOf(toss.output_path) ? 'search' : 'file') : 'none')
  const [path, setPath] = useState(toss?.output_path || '')
  const [say, setSay] = useState('')
  const froms = [...(favs || []), ...(from.includes(':') && !(favs || []).includes(from) ? [from] : [])]
  const ok = project && folder.trim() && name.trim() && (input === 'none' || (input === 'search' ? !!searchOf(path.trim()) : path.trim()))
  const submit = async (e) => {
    e?.preventDefault()
    if (!ok) return
    const where = { root: OWN_ROOT.has(project) ? project : 'lilak', project, folder: folder.trim(), name: name.trim() }
    if (!withTemplate) { onDone(where); return }      // a copy, a merge: the caller says what goes in
    setSay(tr('av_toss_making'))
    try {
      const id = await make({ ...where, from, input: input === 'none' ? '' : path.trim(), search: input === 'search', toss })
      if (from.includes(':')) save(LAST(kind), from)
      onDone({ ...where, id })
    } catch (err) { setSay(err.message) }
  }
  return (
    <div className="av-veil" onMouseDown={(e) => e.target === e.currentTarget && onDone(null)}>
      <form className="av-dialog" onSubmit={submit}>
        <div className="av-row av-head"><span className="av-title">{toss ? tr('av_toss_title', toss.project, toss.run) : title}</span></div>
        <label className="av-drow"><span>{tr('av_f_project')}</span>
          <span className="av-chips">{projects.map((p) => (
            <button key={p} type="button" className={`rl-btn${p === project ? ' on' : ''}`} onClick={() => setProject(p)}>{p}</button>
          ))}</span>
        </label>
        <label className="av-drow"><span>{tr('av_f_folder')}</span>
          {/* A list of a fixed height (it scrolls), so another project does not resize the dialog. */}
          <span className="av-flist">
            <input className="rl-in" value={folder} onChange={(e) => setFolder(e.target.value)} />
            <span className="av-flist-in">{[...(places.get(project) || [])].sort().map((f) => (
              <button key={f} type="button" className={`av-fitem${f === folder ? ' on' : ''}`} onClick={() => setFolder(f)}>{f}</button>
            ))}</span>
          </span>
        </label>
        <label className="av-drow"><span>{tr('av_f_name')}</span>
          <span className="av-chips"><input className="rl-in" style={{ width: 240 }} autoFocus={!toss} value={name}
            onChange={(e) => setName(e.target.value)} /><span className="av-sub">.mac</span></span>
        </label>
        {withTemplate && (<>
          <label className="av-drow"><span>{tr('av_new_start')}</span>
            <span className="av-flist">
              <span className="av-chips">
                <button type="button" className={`rl-btn${from === 'template' ? ' on' : ''}`} onClick={() => setFrom('template')}>{tr('av_new_template')}</button>
                <button type="button" className={`rl-btn${from === 'blank' ? ' on' : ''}`} onClick={() => setFrom('blank')}>{tr('av_new_blank')}</button>
              </span>
              <span className="av-flist-in av-from">
                {!favs ? <span className="av-sub">{tr('av_loading')}</span> : !froms.length ? <span className="av-sub">{tr('av_new_nofav')}</span>
                  : froms.map((id) => (
                    <button key={id} type="button" className={`av-fitem${id === from ? ' on' : ''}`} title={id} onClick={() => setFrom(id)}><Ico name="star" weight="fill" /> {id.split(':').pop()}</button>
                  ))}
              </span>
            </span>
          </label>
          <label className="av-drow"><span>{tr('av_toss_input')}</span>
            <span className="av-flist">
              <span className="av-chips">
                <button type="button" className={`rl-btn${input === 'none' ? ' on' : ''}`} onClick={() => setInput('none')}>{tr('av_new_noinput')}</button>
                <button type="button" className={`rl-btn${input === 'file' ? ' on' : ''}`} onClick={() => setInput('file')}>{toss ? 'InputFileName' : 'InputFile'}</button>
                {/* ponytail: search only for a run from nptool runner (Name, RunID, tag from its output's name); +new's waits. */}
                <button type="button" className={`rl-btn${input === 'search' ? ' on' : ''}`} disabled={!toss} title={toss ? '' : tr('av_toss_search_off')} onClick={() => setInput('search')}>{tr('av_toss_search')}</button>
              </span>
              {/* Always there (greyed with none, the line blank but for search): a choice does not change the dialog's height. */}
              <input className="rl-in rl-mono" value={path} placeholder="/path/to/file.root" disabled={input === 'none'} onChange={(e) => setPath(e.target.value)} />
              <span className="av-sub av-keep">{input !== 'search' ? '' : (() => { const s = searchOf(path.trim()); return s ? `LKRun/Name ${s.name} · RunID ${s.run} · SearchRun ${s.tag} · InputPath ${s.path}` : tr('av_toss_search_bad') })()}</span>
            </span>
          </label>
        </>)}
        {say ? <div className="av-drow"><span /><span className="av-sub">{say}</span></div> : null}
        <div className="av-drow av-dfoot">
          <button type="button" className="rl-btn" onClick={() => onDone(null)}>{tr('av_cancel')}</button>
          <button type="submit" className="rl-btn rl-go" disabled={!ok}>{tr('av_make')}</button>
        </div>
      </form>
    </div>
  )
}

/** Make the file the dialog asked for; its id. A favourite is copied (a run from nptool runner through
 *  tossText: its output found by SearchRun, or as the task's InputFileName); an input is then set in it (LKRun/InputFile). */
async function make({ root, project, folder, name, from, input, search, toss }) {
  const where = { root, project, folder, name }
  let made
  if (from.includes(':')) {
    const t = await loadFile(from)
    if (t?.text == null) throw new Error(t?.detail || tr('av_toss_notpl', from))
    const text = toss && input ? tossText(t.text, { output: input, run: toss.run, label: toss.label, project: toss.project, template: from, search })
      : input ? withInput(t.text, input) : t.text
    made = await newFile({ ...where, text })
  } else {
    made = await newFile({ ...where, template: from === 'template' })
    if (input && made?.id) {
      const f = await loadFile(made.id)
      await saveFile(made.id, f.version, { text: withInput(f.text, input) })
    }
  }
  // Made before (409): that one opens.
  const id = made?.id || `${root}:${root === project ? '' : `${project}/`}${folder}/${name}.mac`
  // A run from nptool runner writes beside its file (LKRun/OutputPath data_reco): its folder made now.
  if (toss) await fixOutDir(id, { path: 'data_reco', make: true }).catch(() => {})
  return id
}

/** Ask where a new file goes: { root, project, folder, name }, or null (cancelled). With `withTemplate` (+new,
 *  a run from nptool runner) the dialog also asks what goes in and makes it: then { …, id }. */
export function askNewFile(opts) {
  return new Promise((resolve) => {
    const host = document.createElement('div')
    document.body.appendChild(host)
    const root = createRoot(host)
    root.render(<Form {...opts} onDone={(v) => { root.unmount(); host.remove(); resolve(v) }} />)
  })
}
