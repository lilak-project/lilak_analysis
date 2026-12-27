import './strings.js'
import { Fragment, useEffect, useMemo, useState } from 'react'
import { load, save, RackTable, RackRow, RackStar, useColumnWidths, isFav, withFav } from 'racklist'
import { tr } from 'lilak-ui/i18n.jsx'
import Icon from 'lilak-ui/icons.jsx'
import { IC_ROW } from 'racklist/iconsize.js'
import { treeOf, allDirs } from './tree.js'
import { hitIn, startPick } from './pick.js'
import { LedgerList } from './Ledgers.jsx'

// Home, as lilak flow's: the run scripts by their folders under the projects root (a folder opens or
// folds by a click on its line), or all in one list. A click picks a script, a right click opens its
// editor. Which folders are open is kept per browser; a search opens every folder that holds a match.
const KEY = 'nptool_runner.dirs.open'
const MODE = 'nptool_runner.dirs.mode'     // 'tree' (by folder) or 'ledgers' (every _runs.tsv)
const FAVS = 'nptool_runner.dirs.favs'     // only the favourites shown
const COLS = [
  { k: 'chk', label: '', w: 26, fix: true },
  { k: 'fav', label: '', w: 28, fix: true },
  { k: 'num', label: '#', w: 40, fix: true },
  { k: 'name', label: 'np_f_name', w: 380, min: 160 },
  { k: 'kind', label: 'np_f_kind', w: 190, min: 60 },
  { k: 'events', label: 'np_f_events', w: 80, num: true },
  { k: 'updated', label: 'np_f_updated', w: 130 },
]

export default function DirView({ api }) {
  const files = useMemo(() => (api.doc?.scripts || []).map((s) => ({ ...s, path: s.id })), [api.doc?.scripts])
  const q = String(api.query || '').trim().toLowerCase()
  // A favourite is the rack's: the script wearing the tag `favorite`, saved with its tags.
  const [favNow, setFavNow] = useState({})
  const starred = (f) => (f.id in favNow ? favNow[f.id] : isFav(api.def, f))
  const star = (f) => {
    const on = !starred(f)
    setFavNow((m) => ({ ...m, [f.id]: on }))
    Promise.resolve(api.commit({ scripts: (api.doc?.scripts || []).map((x) => (x.id === f.id ? withFav(api.def, x, on) : x)) },
      tr(on ? 'rk_fav_on' : 'rk_fav_off', f.name)))
      .finally(() => setFavNow((m) => { const { [f.id]: _, ...rest } = m; return rest }))
  }
  const [favOnly, setFavOnlyNow] = useState(() => !!load(FAVS, false))
  const setFavOnly = (v) => { setFavOnlyNow(v); save(FAVS, v) }
  const shown = useMemo(() => files.filter((f) => (!q || `${f.path} ${f.label} ${f.kind}`.toLowerCase().includes(q)) && (!favOnly || isFav(api.def, f))),
    [files, q, favOnly, api.def])
  const tree = useMemo(() => treeOf(shown), [shown])
  const [open, setOpen] = useState(() => new Set(load(KEY, [])))
  const keep = (s) => { setOpen(s); save(KEY, [...s]) }
  const flip = (p) => { const s = new Set(open); s.has(p) ? s.delete(p) : s.add(p); keep(s) }
  const isOpen = (p) => !!q || open.has(p)
  useEffect(() => { startPick(api); return () => startPick(api) }, [])   // eslint-disable-line react-hooks/exhaustive-deps
  const [mode, setModeNow] = useState(() => (load(MODE, 'tree') === 'ledgers' ? 'ledgers' : 'tree'))   // 'files' is gone: by folder
  const setMode = (m) => { setModeNow(m); save(MODE, m) }

  const { drag, sized } = useColumnWidths('nptool_runner.dirs.cols', COLS)
  const cols = sized(COLS.map((c) => ({ ...c, label: c.label && tr(c.label) })), Infinity)
  let n = 0
  const order = []   // the scripts as shown, top to bottom: a shift-click picks the ones between
  const dir = (d, depth) => (
    <Fragment key={d.path}>
      <RackRow cols={cols} className="av-dirrow rl-hit" onClick={() => flip(d.path)}
        onContextMenu={(e) => { e.preventDefault(); flip(d.path) }}
        cell={{ chk: '', fav: '', num: ++n, name: <span className="av-dname" style={{ paddingLeft: depth * 16 }} aria-expanded={isOpen(d.path)}>
          <Icon name={isOpen(d.path) ? 'caret-down' : 'caret-right'} size={IC_ROW} /><Icon name="folder" size={IC_ROW} /> {d.name}</span>,
          kind: tr('np_dirs_n', d.count), events: '', updated: '' }} />
      {isOpen(d.path) && body(d, depth + 1)}
    </Fragment>
  )
  const file = (f, depth, withPath = false, top = false) => {
    const at = order.push(f.id) - 1
    const on = !!api.picked?.has(f.id)
    return (
      <RackRow key={top ? `fav:${f.id}` : f.id} cols={cols} className={`av-frow rl-hit${on ? ' on' : ''}${top ? ' av-fav-top' : ''}`}
        onClick={(e) => hitIn(api, order, at, e.shiftKey)}
        onContextMenu={(e) => { e.preventDefault(); api.openItem(f.id) }}
        cell={{ chk: <input type="checkbox" checked={on} readOnly tabIndex={-1} />, fav: <RackStar on={starred(f)} onToggle={() => star(f)} />, num: ++n,
          name: <span className="av-dname" title={`${f.path}\n${tr('np_dirs_open_hint')}`} style={{ paddingLeft: Math.max(depth, 0) * 16 + (depth >= 0 ? 11 : 0) }}>
          <Icon name="file" size={IC_ROW} /> {f.name}
          {withPath && <span className="av-file-path">{f.path.split('/').slice(0, -1).join('/')}/</span>}</span>,
          kind: f.kind, events: f.events ?? '', updated: f.updated }} />
    )
  }
  const body = (d, depth) => (<>{d.dirs.map((c) => dir(c, depth))}{d.files.map((f) => file(f, depth))}</>)

  const dirs = mode === 'tree' ? allDirs(tree) : []
  const favTop = mode === 'tree' && !favOnly ? shown.filter((f) => starred(f)) : []
  const allOpen = dirs.length > 0 && dirs.every((p) => open.has(p))
  return (
    <div className="av-dirs rl-browse">
      <div className="av-dirs-bar">
        {mode === 'tree' && (
          <button type="button" className="rl-btn rl-swap" onClick={() => keep(allOpen ? new Set() : new Set(allDirs(tree)))}>
            {tr(allOpen ? 'np_t_shut_all' : 'np_t_open_all')}</button>
        )}
        <span className="av-tag">{mode === 'ledgers' ? tr('np_lg_hint') : tr('np_dirs_count', shown.length)}</span>
        <button type="button" className={`rl-btn${favOnly ? ' on' : ''}`} aria-pressed={favOnly} onClick={() => setFavOnly(!favOnly)}>{tr('np_dirs_favs')}</button>
        {/* How home lists: by folder, or every project's run record (its _runs.tsv). */}
        <button type="button" className="rl-btn np-view-btn" title={tr(mode === 'tree' ? 'np_dirs_to_ledgers' : 'np_dirs_to_tree')}
          onClick={() => setMode(mode === 'tree' ? 'ledgers' : 'tree')}>{tr(`np_dirs_m_${mode}`)}</button>
      </div>
      {mode === 'ledgers' ? <LedgerList api={api} favOnly={favOnly} /> : (<>
        <RackTable cols={cols} onDrag={drag('')}><>{favTop.map((f) => file(f, -1, true, true))}{body(tree, 0)}</></RackTable>
        {!shown.length && <div className="av-say">{tr('np_dirs_none')}</div>}
      </>)}
    </div>
  )
}
