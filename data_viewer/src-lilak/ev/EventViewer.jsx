/**
 * Event mode (NEON): one LILAK output file, an event at a time, in pictures the person
 * arranges. The pictures stand as icons on the left; one dragged onto the screen opens there —
 * dropped on a side of a panel it splits it, in its middle it joins it as a tab — and every
 * border is dragged to size (dockview). The arrangement is kept per browser.
 */
import '../strings.js'
import { useEffect, useRef, useState } from 'react'
import { DockviewReact } from 'dockview'
import 'dockview/dist/styles/dockview.css'
import '@neon/neon.css'
import { Screen, Spacer, Command } from '@neon/index'
import { tr } from 'lilak-ui/i18n.jsx'
import { GridFour, Rows, WaveSine, Cube, Cpu, ChartBar } from '@phosphor-icons/react'
import { useEv, open, go, setLayer, setAccumulate, setValue } from './store.js'
import { PORTAL_BASE, authHeaders } from 'racklist/portal.js'
import { PadPlaneXZ, SideYZ, Channel, Later } from './panels.jsx'
import './ev.css'

// The pictures: what each is, its icon, and whether it is made yet.
const KINDS = [
  { k: 'padxz', icon: GridFour, label: 'ev_k_padxz', C: PadPlaneXZ },
  { k: 'sideyz', icon: Rows, label: 'ev_k_sideyz', C: SideYZ },
  { k: 'channel', icon: WaveSine, label: 'ev_k_channel', C: Channel },
  { k: 'ev3d', icon: Cube, label: 'ev_k_3d', later: true },
  { k: 'silicon', icon: Cpu, label: 'ev_k_silicon', later: true },
  { k: 'vars', icon: ChartBar, label: 'ev_k_vars', later: true },
]
const byK = Object.fromEntries(KINDS.map((x) => [x.k, x]))
const components = Object.fromEntries(KINDS.map((x) => [x.k, () => (x.C ? <x.C /> : <Later what={tr(x.label)} />)]))
const LAYOUT = 'data_viewer.ev.layout'
const DIR = { top: 'above', bottom: 'below', left: 'left', right: 'right', center: 'within' }
const MIME = 'application/x-ev-picture'

let seq = 0
function add(api, k, where) {
  const x = byK[k]
  api.addPanel({ id: `${k}-${Date.now()}-${seq++}`, component: k, title: tr(x.label), ...(where ? { position: where } : {}) })
}

/** The first arrangement: the pad plane, beside it the channel over the side view. */
function first(api) {
  api.addPanel({ id: 'padxz-0', component: 'padxz', title: tr('ev_k_padxz') })
  api.addPanel({ id: 'channel-0', component: 'channel', title: tr('ev_k_channel'), position: { referencePanel: 'padxz-0', direction: 'right' },
    initialWidth: Math.round(api.width * 0.42) })
  api.addPanel({ id: 'sideyz-0', component: 'sideyz', title: tr('ev_k_sideyz'), position: { referencePanel: 'channel-0', direction: 'below' },
    initialHeight: Math.round(api.height * 0.5) })
}

// Viewer templates (the server's, shared): an arrangement kept under a name (atomx …). A file opened with one
// (`?t=atomx`, lilak flow's view on a run with that detector) starts in it; without one, this browser's last.
const tplAsk = async (name, layout) => {
  const r = await fetch(`${PORTAL_BASE}/api/templates${name ? `/${name}` : ''}`, layout ? { method: 'PUT',
    headers: { ...authHeaders(), 'Content-Type': 'application/json' }, body: JSON.stringify({ layout }) } : { headers: authHeaders() })
  const b = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(b.detail || `${r.status}`)
  return b
}

export default function EventViewer({ path, head, tpl = '' }) {
  const s = useEv()
  const api = useRef(null)
  const [tpls, setTpls] = useState(null)
  const [tplName, setTplName] = useState(tpl)
  const [tplSay, setTplSay] = useState('')
  const [ready, setReady] = useState(false)
  useEffect(() => { tplAsk('').then(setTpls, (e) => { setTpls({}); setTplSay(e.message) }) }, [])
  const applyTpl = (n) => { const a = api.current, t = tpls?.[n]; if (a && t) { try { a.fromJSON(t) } catch { a.clear(); first(a) } setTplName(n) } }
  // Asked for a template: once the dock and the list are there, it is laid out (none yet by that name: say so).
  const asked = useRef(false)
  useEffect(() => {
    if (!tpl || asked.current || !ready || !tpls) return
    asked.current = true
    if (tpls[tpl]) applyTpl(tpl); else setTplSay(tr('ev_tpl_none', tpl))
  }, [ready, tpls])   // eslint-disable-line react-hooks/exhaustive-deps
  const saveTpl = () => {
    const n = tplName.trim().toLowerCase()
    if (!n || !api.current) return
    tplAsk(n, api.current.toJSON()).then((all) => { setTpls(all); setTplSay(tr('ev_tpl_saved', n)) }, (e) => setTplSay(e.message))
  }
  const [to, setTo] = useState('')
  const [skip, setSkip] = useState(10)
  useEffect(() => { open(path) }, [path])
  // Keys: ← → an event, Home/End the first/last, PageUp/PageDown the skip.
  useEffect(() => {
    const on = (e) => {
      if (e.target.closest?.('input, textarea')) return
      const m = { ArrowRight: 1, ArrowLeft: -1, PageDown: skip, PageUp: -skip }[e.key]
      if (m) { e.preventDefault(); go(s.n + m) }
      if (e.key === 'Home') go(0)
      if (e.key === 'End') go((s.info?.entries || 1) - 1)
    }
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  }, [s.n, s.info, skip])
  const onReady = (e) => {
    api.current = e.api
    let saved = null
    try { saved = JSON.parse(localStorage.getItem(LAYOUT) || 'null') } catch { saved = null }
    try { if (saved) e.api.fromJSON(saved); else first(e.api) } catch { e.api.clear(); first(e.api) }
    e.api.onDidLayoutChange(() => { try { localStorage.setItem(LAYOUT, JSON.stringify(e.api.toJSON())) } catch { /* private mode */ } })
    // An icon dragged from the rail: taken anywhere on the dock.
    e.api.onUnhandledDragOverEvent((d) => { if (d.nativeEvent.dataTransfer?.types.includes(MIME)) d.accept() })
    setReady(true)
  }
  const onDidDrop = (e) => {
    const k = e.nativeEvent.dataTransfer?.getData(MIME)
    if (!k || !byK[k]) return
    const direction = DIR[e.position] || 'within'
    add(e.api, k, e.group ? { referenceGroup: e.group, direction } : { direction })
  }
  const total = s.info?.entries || 0
  const counts = s.ev?.counts || {}
  const has = (name) => Object.keys(counts).some((b) => b.toLowerCase().includes(name))
  const layer = (k, label, there = true) => (
    <Command key={k} small on={s.layers[k] && there} disabled={!there} onRun={() => setLayer(k, !s.layers[k])}>{label}</Command>
  )
  const top = (<>
    {head}
    <Spacer />
    <Command small disabled={!total || s.n <= 0} onRun={() => go(0)}>⏮</Command>
    <Command small disabled={!total || s.n <= 0} onRun={() => go(s.n - skip)}>-{skip}</Command>
    <Command small disabled={!total || s.n <= 0} onRun={() => go(s.n - 1)}>◀</Command>
    <form className="ev-goto" onSubmit={(e) => { e.preventDefault(); if (to !== '') go(+to); setTo('') }}>
      <input className="neon-input ev-num" inputMode="numeric" value={to} placeholder={String(s.n)} title={tr('ev_goto')}
        onChange={(e) => setTo(e.target.value.replace(/\D/g, ''))} />
      <span className="ev-of">/ {total ? total - 1 : '–'}</span>
    </form>
    <Command small primary disabled={!total || s.n >= total - 1} onRun={() => go(s.n + 1)}>▶</Command>
    <Command small disabled={!total || s.n >= total - 1} onRun={() => go(s.n + skip)}>+{skip}</Command>
    <Command small disabled={!total || s.n >= total - 1} onRun={() => go(total - 1)}>⏭</Command>
    <input className="neon-input ev-num ev-skip" inputMode="numeric" value={skip} title={tr('ev_skip')}
      onChange={(e) => setSkip(Math.max(1, +e.target.value.replace(/\D/g, '') || 1))} />
  </>)
  const status = (<>
    <span>{s.error ? <span className="ev-bad">{s.error}</span> : s.busy ? tr('ev_loading') : tr('ev_status', s.n, s.ev?.pads.length ?? 0, counts)}</span>
    <Spacer />
    {layer('raw', 'raw')}{layer('shaped', 'shaped')}{layer('sim', 'MC')}
    {layer('hits', 'hit', has('hit'))}{layer('clusters', 'cluster', has('cluster'))}{layer('tracks', 'track', has('track'))}
    <span className="ev-sep" />
    <Command small on={s.value === 'max'} onRun={() => setValue('max')}>max</Command>
    <Command small on={s.value === 'sum'} onRun={() => setValue('sum')}>sum</Command>
    <Command small on={s.accumulate} onRun={() => setAccumulate(!s.accumulate)}>{tr('ev_accumulate')}</Command>
  </>)
  return (
    <Screen top={top} status={status}>
      <div className="ev-body">
        <nav className="ev-rail">
          {KINDS.map((x) => (
            <button key={x.k} type="button" className={`ev-icon${x.later ? ' later' : ''}`} title={tr(x.later ? 'ev_icon_later' : 'ev_icon_hint', tr(x.label))}
              draggable onDragStart={(e) => { e.dataTransfer.setData(MIME, x.k); e.dataTransfer.effectAllowed = 'copy' }}
              onClick={() => api.current && add(api.current, x.k, null)}>
              <x.icon size={22} weight="duotone" /><span>{tr(x.label)}</span>
            </button>
          ))}
          <div className="ev-tpl" title={tr('ev_tpl_hint')}>
            <span className="ev-tpl-h">{tr('ev_tpl')}</span>
            {Object.keys(tpls || {}).sort().map((n) => (
              <button key={n} type="button" className={`ev-tpl-b${n === tplName ? ' on' : ''}`} onClick={() => applyTpl(n)}>{n}</button>
            ))}
            <form onSubmit={(e) => { e.preventDefault(); saveTpl() }}>
              <input className="neon-input ev-tpl-in" value={tplName} placeholder="atomx" aria-label={tr('ev_tpl_name')}
                onChange={(e) => setTplName(e.target.value.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40))} />
              <button type="submit" className="ev-tpl-b" disabled={!tplName.trim()}>{tr('ev_tpl_save')}</button>
            </form>
            {tplSay ? <span className="ev-tpl-say">{tplSay}</span> : null}
          </div>
          <button type="button" className="ev-icon ev-reset" title={tr('ev_reset_hint')} onClick={() => { const a = api.current; if (a) { a.clear(); first(a) } }}>
            <span>{tr('ev_reset')}</span>
          </button>
        </nav>
        <div className="ev-dock">
          <DockviewReact className="dockview-theme-abyss ev-dv" components={components} onReady={onReady} onDidDrop={onDidDrop} />
          {/* The file could not be read as events (empty, no event tree): said over the pictures, not only in the status line. */}
          {s.error && !s.info ? <div className="ev-nofile"><b>{tr('ev_nofile')}</b><span>{s.error}</span><span>{tr('ev_nofile_hint')}</span></div> : null}
        </div>
      </div>
    </Screen>
  )
}
