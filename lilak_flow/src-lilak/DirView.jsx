import { Fragment, useEffect, useMemo, useState } from 'react'
import { load, save, RackTable, RackRow, RackStar, useColumnWidths, isFav, withFav } from 'racklist'
import { tr } from 'lilak-ui/i18n.jsx'
import Icon from 'lilak-ui/icons.jsx'
import { IC_ROW } from 'racklist/iconsize.js'
import { treeOf, allDirs } from './tree.js'
import { HIDDEN, rootOf } from './api.js'
import { hitIn, startPick } from './pick.js'

// The home tab: the files, by their folders (each opened or folded by a click on its line) or all in
// one list. As a rack list: a click picks a file (the menu acts on the picked ones), a right click opens
// its editor (the flow board from the editor's flow button, or the menu). Which folders are open is kept per browser. A search opens every folder
// that holds a match.
const KEY = 'lilak_flow.dirs.open'
const COLS = [
  { k: 'chk', label: '', w: 26, fix: true },
  { k: 'fav', label: '', w: 28, fix: true },
  { k: 'num', label: '#', w: 40, fix: true },
  { k: 'name', label: 'av_dirs_c_name', w: 420, min: 160 },
  { k: 'count', label: 'av_dirs_c_count', w: 64, num: true },
  { k: 'updated', label: 'av_dirs_c_time', w: 130 },
]
const MODE = 'lilak_flow.dirs.mode'
const FAVS = 'lilak_flow.dirs.favs'   // only the favourites shown   // 'tree' (by folder) or 'files' (every file, the last changed first)

export default function DirView({ api }) {
  // LILAK's own and shared files stay out; another root's are under its name (workspace/…, nptool_runner/…).
  const files = useMemo(() => (api.doc?.flows || []).filter((f) => !HIDDEN.has(f.project))
    .map((f) => (rootOf(f) === 'lilak' ? f : { ...f, path: `${rootOf(f)}/${f.path}` })), [api.doc?.flows])
  const q = String(api.query || '').trim().toLowerCase()
  // A favourite is the rack's: the file wearing the tag `favorite` (racklist isFav), saved with its tags.
  // The star turns as it is pressed, and back only if the save does not go through.
  const [favNow, setFavNow] = useState({})
  const starred = (f) => (f.id in favNow ? favNow[f.id] : isFav(api.def, f))
  const star = (f) => {
    const on = !starred(f)
    setFavNow((m) => ({ ...m, [f.id]: on }))
    Promise.resolve(api.commit({ flows: (api.doc?.flows || []).map((x) => (x.id === f.id ? withFav(api.def, x, on) : x)) },
      tr(on ? 'rk_fav_on' : 'rk_fav_off', f.name)))
      .finally(() => setFavNow((m) => { const { [f.id]: _, ...rest } = m; return rest }))
  }
  const [favOnly, setFavOnlyNow] = useState(() => !!load(FAVS, false))
  const setFavOnly = (v) => { setFavOnlyNow(v); save(FAVS, v) }
  const shown = useMemo(() => files.filter((f) => (!q || f.path.toLowerCase().includes(q)) && (!favOnly || isFav(api.def, f))),
    [files, q, favOnly, api.def])
  const tree = useMemo(() => treeOf(shown), [shown])
  const [open, setOpen] = useState(() => new Set(load(KEY, [])))
  const keep = (s) => { setOpen(s); save(KEY, [...s]) }
  const flip = (p) => { const s = new Set(open); s.has(p) ? s.delete(p) : s.add(p); keep(s) }
  const isOpen = (p) => !!q || open.has(p)
  // The file of the editor in sight (each column's tab, and the lead tab when it is a file's board):
  // its row lit, and its folders opened once when it comes into sight.
  const sight = new Set([...(api.panes?.cols || []).map((c) => api.panes.current(c)), api.tab].filter(Boolean)
    .flatMap((t) => [t.who, t.id, String(t.id || '').replace(/^[a-z]+:/, '')]).filter(Boolean))
  const here = files.find((f) => sight.has(f.id))
  useEffect(() => {
    if (!here) return
    const parts = here.path.split('/').slice(0, -1)
    const need = parts.map((_, i) => parts.slice(0, i + 1).join('/')).filter((p) => !open.has(p))
    if (need.length) keep(new Set([...open, ...need]))
  }, [here?.id])   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { startPick(api); return () => startPick(api) }, [])   // eslint-disable-line react-hooks/exhaustive-deps
  const [mode, setModeNow] = useState(() => load(MODE, 'tree'))
  const setMode = (m) => { setModeNow(m); save(MODE, m) }
  // Every file, the favourites first, then the last changed.
  const flat = useMemo(() => [...shown].sort((a, b) => (isFav(api.def, b) - isFav(api.def, a)) || String(b.updated).localeCompare(String(a.updated))), [shown, api.def])

  // A rack table: a row number, then a cell each for the name (indented by its folder, a folder's blue
  // with its folder icon), how many under a folder (a file's parameter rows), and when a file last changed.
  const { drag, sized } = useColumnWidths('lilak_flow.dirs.cols', COLS)
  const cols = sized(COLS.map((c) => ({ ...c, label: c.label && tr(c.label) })), Infinity)
  let n = 0
  const order = []   // the files as shown, top to bottom: a shift-click picks the ones between
  const dir = (d, depth) => (
    <Fragment key={d.path}>
      <RackRow cols={cols} className="av-dirrow rl-hit" onClick={() => flip(d.path)}
        onContextMenu={(e) => { e.preventDefault(); flip(d.path) }}
        cell={{ chk: '', fav: '', num: ++n, name: <span className="av-dname" style={{ paddingLeft: depth * 16 }} aria-expanded={isOpen(d.path)}>
          <Icon name={isOpen(d.path) ? 'caret-down' : 'caret-right'} size={IC_ROW} /><Icon name="folder" size={IC_ROW} /> {d.name}</span>,
          count: d.count, updated: '' }} />
      {isOpen(d.path) && body(d, depth + 1)}
    </Fragment>
  )
  // top: a favourite shown again above the folders (with its folder), as the rack's lists put favourites first.
  const file = (f, depth, withPath = false, top = false) => {
    const at = order.push(f.id) - 1
    const on = !!api.picked?.has(f.id)
    return (
      <RackRow key={top ? `fav:${f.id}` : f.id} cols={cols} className={`av-frow rl-hit${on ? ' on' : ''}${top ? ' av-fav-top' : ''}${here?.id === f.id ? ' av-here' : ''}`}
        onClick={(e) => hitIn(api, order, at, e.shiftKey)}
        onContextMenu={(e) => { e.preventDefault(); api.openItem(f.id) }}
        cell={{ chk: <input type="checkbox" checked={on} readOnly tabIndex={-1} />, fav: <RackStar on={starred(f)} onToggle={() => star(f)} />, num: ++n,
          name: <span className="av-dname" title={`${f.path}\n${tr('av_dirs_open_hint')}`} style={{ paddingLeft: Math.max(depth, 0) * 16 + (depth >= 0 ? 11 : 0) }}>
          <Icon name="file" size={IC_ROW} /> {f.name}{f.flow ? <span className="av-file-run">{tr('av_has_run')}</span> : null}
          {withPath && <span className="av-file-path">{f.path.split('/').slice(0, -1).join('/')}/</span>}</span>,
          count: f.count, updated: f.updated }} />
    )
  }
  const body = (d, depth) => (<>{d.dirs.map((c) => dir(c, depth))}{d.files.map((f) => file(f, depth))}</>)

  const dirs = mode === 'tree' ? allDirs(tree) : []
  // By folder, the favourites stand on top on their own, then the folders (where they also are).
  const favTop = mode === 'tree' && !favOnly ? shown.filter((f) => starred(f)) : []
  const allOpen = dirs.length > 0 && dirs.every((p) => open.has(p))
  return (
    <div className="av-dirs rl-browse">
      <div className="av-dirs-bar">
        {/* Leftmost, by folder only: open every folder, or (all open) fold them all. */}
        {mode === 'tree' && (
          <button type="button" className="rl-btn rl-swap" onClick={() => keep(allOpen ? new Set() : new Set(allDirs(tree)))}>
            {tr(allOpen ? 'av_t_shut_all' : 'av_t_open_all')}</button>
        )}
        <span className="av-tag">{tr('av_dirs_count', shown.length)}</span>
        <button type="button" className={`rl-btn${favOnly ? ' on' : ''}`} aria-pressed={favOnly} onClick={() => setFavOnly(!favOnly)}>{tr('av_dirs_favs')}</button>
        {/* One button, rightmost: it says the view in sight and turns to the other. */}
        <button type="button" className="rl-btn rl-swap" title={tr(mode === 'tree' ? 'av_dirs_to_files' : 'av_dirs_to_tree')}
          onClick={() => setMode(mode === 'tree' ? 'files' : 'tree')}>{tr(mode === 'tree' ? 'av_dirs_tree' : 'av_dirs_files')}</button>
      </div>
      <RackTable cols={cols} onDrag={drag('')}>{mode === 'files' ? flat.map((f) => file(f, -1, true)) : <>{favTop.map((f) => file(f, -1, true, true))}{body(tree, 0)}</>}</RackTable>
      {!shown.length && <div className="av-say">{tr('av_dirs_none')}</div>}
    </div>
  )
}
