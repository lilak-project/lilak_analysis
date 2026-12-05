/**
 * ROOT mode (NEON): one .root's keys on the left — folders and trees open in place, a tree to its
 * branches — and what is picked drawn by JSROOT in dock panels the person arranges: a click opens it
 * in the panel group in use, a drag drops it where it lands (a side splits, the middle joins as a tab).
 * A panel is one of three: an object (canvas, histogram, graph …; members when JSROOT cannot draw it),
 * LILAK's drawings (LKDrawingGroup, as LKDataViewer lays them out) or a tree's expression (`fX`,
 * `fX:fY`, with a cut) — the variables of the file put together in 1D and 2D.
 */
import '../strings.js'
import { useEffect, useRef, useState } from 'react'
import { DockviewReact } from 'dockview'
import 'dockview/dist/styles/dockview.css'
import { Screen, Spacer } from '@neon/index'
import { tr } from 'lilak-ui/i18n.jsx'
import { openRoot } from '../rootfile.js'
import DrawingView from './DrawingView.jsx'
import './root.css'

const DRAWABLE = /^(TCanvas|TH[123]|TGraph|TMultiGraph|TProfile|TF[123]|THStack|TEfficiency|TPad|TEllipse|TLine|TBox|TPaveText|TLatex|TGeo)/
const isDir = (cls) => /^TDirectory/.test(cls)
const isTree = (cls) => /^(TTree|TNtuple|TChain)/.test(cls)
const isDrawings = (cls) => /^LKDrawing/.test(cls)
const MIME = 'application/x-dv-key'
const DIR = { top: 'above', bottom: 'below', left: 'left', right: 'right', center: 'within' }

// The file and JSROOT, one each a page: every panel reads from them.
let shared = { path: '', file: null, lib: null }
async function fileOf(path) {
  if (shared.path === path && shared.file) return shared
  const lib = await import('jsroot')
  shared = { path, lib, file: await openRoot(path) }
  return shared
}

const keysOf = (dir, at) => (dir.fKeys || []).map((k) => ({
  path: `${at}${k.fName};${k.fCycle}`, name: k.fName, cycle: k.fCycle, cls: k.fClassName, title: k.fTitle,
}))
const branchesOf = (b) => (b?.fBranches?.arr || []).map((x) => ({ name: x.fName, cls: x.fClassName || '', kids: x }))
const kindOf = (cls) => (isDrawings(cls) ? 'drawings' : isTree(cls) ? 'tree' : 'obj')

/** JSROOT drawing into a box that follows its panel. */
function useDraw(box, draw, deps) {
  const [err, setErr] = useState('')
  useEffect(() => {
    let alive = true
    const el = box.current
    ;(async () => {
      try {
        const { lib } = shared
        await new Promise((r) => setTimeout(r, 30))   // JSROOT hides a canvas it measures too small
        if (!alive || !el || !lib) return
        lib.cleanup(el)
        await draw(lib, el)
        setErr('')
      } catch (e) { if (alive) setErr(String(e?.message || e)) }
    })()
    const ro = new ResizeObserver(() => { if (el?.firstChild && shared.lib) shared.lib.resize(el) })
    ro.observe(el)
    return () => { alive = false; ro.disconnect(); if (shared.lib && el) shared.lib.cleanup(el) }
  }, deps)   // eslint-disable-line react-hooks/exhaustive-deps
  return err
}

/** An object: drawn as ROOT draws it, or its members when JSROOT has no drawing for it. */
function ObjPanel({ params }) {
  const box = useRef(null)
  const err = useDraw(box, async (lib, el) => {
    const obj = await shared.file.readObject(params.key)
    await lib.draw(el, obj, DRAWABLE.test(params.cls) ? '' : 'inspect')
  }, [params.key])
  return <div className="dv-panel">{err ? <div className="ev-empty bad">{err}</div> : null}<div ref={box} className="dv-box" /></div>
}

/** LILAK's drawings (tabs of pads), read only. */
function DrawingsPanel({ params }) {
  const [obj, setObj] = useState(null)
  const [err, setErr] = useState('')
  useEffect(() => { shared.file.readObject(params.key).then(setObj, (e) => setErr(String(e?.message || e))) }, [params.key])
  if (err) return <div className="ev-empty bad">{err}</div>
  return obj ? <DrawingView obj={obj} lib={shared.lib} /> : <div className="ev-empty">{tr('ev_loading')}</div>
}

/** A tree's expression, with a cut: 1D (`fX`), 2D (`fX:fY`), as TTree::Draw takes them. */
function TreePanel({ params, api }) {
  const box = useRef(null)
  const [expr, setExpr] = useState(params.expr || '')
  const [cut, setCut] = useState(params.cut || '')
  const [drawn, setDrawn] = useState({ expr: params.expr || '', cut: params.cut || '' })
  const err = useDraw(box, async (lib, el) => {
    if (!drawn.expr) return
    const tree = await shared.file.readObject(params.key)
    await lib.draw(el, tree, drawn.cut ? `${drawn.expr}::${drawn.cut}` : drawn.expr)   // JSROOT: the cut after '::'
  }, [params.key, drawn.expr, drawn.cut])
  const go = (e) => {
    e.preventDefault()
    if (!expr.trim()) return
    setDrawn({ expr: expr.trim(), cut: cut.trim() })
    api?.setTitle(`${params.name}: ${expr.trim()}`)
  }
  return (
    <div className="dv-panel">
      <form className="dv-expr" onSubmit={go}>
        <input className="neon-input dv-expr-in" value={expr} placeholder={tr('rv_expr_ph')} onChange={(e) => setExpr(e.target.value)} />
        <input className="neon-input dv-cut-in" value={cut} placeholder={tr('rv_cut_ph')} onChange={(e) => setCut(e.target.value)} />
        <button type="submit" className="neon-command small" disabled={!expr.trim()}>{tr('rv_draw')}</button>
      </form>
      {err ? <div className="ev-empty bad">{err}</div> : null}
      {!drawn.expr ? <div className="ev-empty">{tr('dv_tree_hint')}</div> : null}
      <div ref={box} className="dv-box" />
    </div>
  )
}

const components = { obj: ObjPanel, drawings: DrawingsPanel, tree: TreePanel }

let seq = 0
function open(api, k, expr = '', where = null) {
  const kind = kindOf(k.cls)
  api.addPanel({
    id: `${kind}-${seq++}-${k.path}`, component: kind,
    title: expr ? `${k.name}: ${expr}` : k.name,
    params: { key: k.path, cls: k.cls, name: k.name, expr },
    ...(where ? { position: where } : {}),
  })
}

/** A tree's branches, nested; a click draws one (a drag places it). */
function Branches({ of, k, api, depth = 1 }) {
  return branchesOf(of).map((b) => {
    const kids = branchesOf(b.kids)
    return (
      <div key={b.name}>
        <button type="button" className="dv-key" style={{ paddingLeft: 6 + depth * 14 }} title={b.cls}
          draggable onDragStart={(e) => e.dataTransfer.setData(MIME, JSON.stringify({ k, expr: b.name }))}
          onClick={() => api && open(api, k, b.name)}>
          <span className="dv-fold" /><span className="dv-name">{b.name}</span><span className="dv-cls">{b.cls}</span>
        </button>
        {kids.length > 0 && <Branches of={b.kids} k={k} api={api} depth={depth + 1} />}
      </div>
    )
  })
}

export default function RootMode({ path, head }) {
  const [keys, setKeys] = useState(null)
  const [error, setError] = useState('')
  const [opened, setOpened] = useState({})   // path → keys (a folder) | tree object (a tree)
  const [api, setApi] = useState(null)
  const ready = useRef(false)
  useEffect(() => {
    let alive = true
    setKeys(null); setError(''); setOpened({}); ready.current = false
    fileOf(path).then(({ file }) => { if (alive) setKeys(keysOf(file, '')) }, (e) => alive && setError(String(e?.message || e)))
    return () => { alive = false }
  }, [path])
  // The first thing worth seeing opens by itself: LILAK's drawings, a canvas, anything drawable.
  useEffect(() => {
    if (!api || !keys || ready.current) return
    ready.current = true
    api.clear()
    const first = keys.find((k) => isDrawings(k.cls)) || keys.find((k) => k.cls === 'TCanvas') || keys.find((k) => DRAWABLE.test(k.cls))
    if (first) open(api, first)
  }, [api, keys])
  const toggle = async (k) => {
    if (opened[k.path]) { setOpened((o) => { const n = { ...o }; delete n[k.path]; return n }); return }
    try {
      const { file } = shared
      const got = isDir(k.cls) ? keysOf(await file.readDirectory(k.path), `${k.path.replace(/;\d+$/, '')}/`) : await file.readObject(k.path)
      setOpened((o) => ({ ...o, [k.path]: got }))
    } catch (e) { setError(String(e?.message || e)) }
  }
  const list = (ks, depth = 0) => ks.map((k) => {
    const sub = opened[k.path]
    const folds = isDir(k.cls) || isTree(k.cls)
    return (
      <div key={k.path}>
        <button type="button" className="dv-key" style={{ paddingLeft: 6 + depth * 14 }} title={tr('dv_key_hint', k.title || k.cls)}
          draggable={!isDir(k.cls)} onDragStart={(e) => e.dataTransfer.setData(MIME, JSON.stringify({ k }))}
          onClick={() => (folds ? toggle(k) : api && open(api, k))}>
          <span className="dv-fold">{folds ? (sub ? '▾' : '▸') : ''}</span>
          <span className="dv-name">{k.name}{k.cycle > 1 ? `;${k.cycle}` : ''}</span><span className="dv-cls">{k.cls}</span>
        </button>
        {sub && isDir(k.cls) && list(sub, depth + 1)}
        {sub && isTree(k.cls) && (<>
          <button type="button" className="dv-key dv-expr-open" style={{ paddingLeft: 20 + depth * 14 }} onClick={() => api && open(api, k)}>{tr('dv_tree_expr')}</button>
          <Branches of={sub} k={k} api={api} depth={depth + 1} />
        </>)}
      </div>
    )
  })
  const onReady = (e) => {
    setApi(e.api)
    e.api.onUnhandledDragOverEvent((d) => { if (d.nativeEvent.dataTransfer?.types.includes(MIME)) d.accept() })
  }
  const onDidDrop = (e) => {
    const raw = e.nativeEvent.dataTransfer?.getData(MIME)
    if (!raw) return
    const { k, expr } = JSON.parse(raw)
    const direction = DIR[e.position] || 'within'
    open(e.api, k, expr || '', e.group ? { referenceGroup: e.group, direction } : { direction })
  }
  return (
    <Screen top={<>{head}<Spacer /></>} status={<span>{error ? <span className="ev-bad">{error}</span> : keys ? tr('dv_keys', keys.length) : tr('rv_opening')}</span>}>
      <div className="ev-body">
        <nav className="dv-keys">
          <div className="dv-path" title={path}>{path}</div>
          {keys && !keys.length ? <div className="ev-empty">{tr('rv_empty')}</div> : null}
          {keys ? list(keys) : null}
        </nav>
        <div className="ev-dock">
          <DockviewReact className="dockview-theme-abyss ev-dv" components={components} onReady={onReady} onDidDrop={onDidDrop}
            watermarkComponent={() => <div className="ev-empty">{tr('dv_dock_hint')}</div>} />
        </div>
      </div>
    </Screen>
  )
}
