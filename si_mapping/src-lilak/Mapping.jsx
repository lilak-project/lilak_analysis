/** One mapping, in its own tab: the same detectors as a wiring flow, by angle, as a sheet and by
 *  channel — picked in one, picked in all — with its tables and the files LILAK reads. A change is
 *  kept at once; undo takes it back. */
import '../../lilak_flow/src-lilak/flowmap.css'
import './si.css'
import './strings.js'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { tr } from 'lilak-ui/i18n.jsx'
import { IconButton } from 'racklist'
import { build, zip } from './api.js'
import Board, { nameOf } from './Board.jsx'
import Place from './Place.jsx'
import Faces from './Faces.jsx'
import Grid from './Grid.jsx'
import Channels from './Channels.jsx'
import Side from './Side.jsx'
import { addCsi, connect, drop, isFaced, mates, patch } from './wiring.js'

const KEYS = ['detectors', 'boards', 'rings', 'db', 'types', 'pins']
const only = (r) => Object.fromEntries(KEYS.map((k) => [k, r[k] || []]))
const VIEWS = ['wires', 'place', 'sheet', 'channels', 'tables', 'files']
const wait = (ms) => new Promise((r) => { setTimeout(r, ms) })

export default function Mapping({ saved, api }) {
  const [rec, setRec] = useState(() => only(saved))
  const [got, setGot] = useState(null)
  const [sel, setPicked] = useState(() => new Set())
  const [view, setView] = useState('wires')
  const [past, setPast] = useState([])
  // Only what is still there: an undo, or another's change, takes picked ones away.
  const picked = useMemo(() => { const all = new Set([...rec.detectors, ...rec.boards].map((x) => x.id)); return new Set([...sel].filter((id) => all.has(id))) }, [sel, rec])
  const now = useRef(api), next = useRef(null), busy = useRef(false)
  now.current = api
  // Another's change (or this one, kept) comes back in the document.
  useEffect(() => { if (!busy.current) setRec(only(saved)) }, [saved])

  // Saves go one after another, each on the document the last one gave: a quick second change must not
  // look like someone else's.
  const keep = useCallback(async () => {
    if (busy.current) return
    busy.current = true
    while (next.current) {
      const [r, said] = next.current
      next.current = null
      const { doc, commit } = now.current
      const ok = await commit({ mappings: doc.mappings.map((m) => (m.id === saved.id ? { ...m, ...r, updatedAt: new Date().toISOString() } : m)) }, said)
      for (let i = 0; i < 50 && now.current.doc === doc; i++) await wait(10)
      if (!ok) { next.current = null; setPast([]); setRec(only(now.current.doc.mappings.find((m) => m.id === saved.id) || saved)) }
    }
    busy.current = false
  }, [saved.id])   // eslint-disable-line react-hooks/exhaustive-deps
  const put = (r, said) => { setRec(r); next.current = [r, said]; keep() }
  const change = (r, said) => { if (r === rec) return; setPast((p) => [...p.slice(-49), rec]); put(r, said) }
  const undo = () => { if (!past.length) return; setPast(past.slice(0, -1)); put(past.at(-1), tr('si_undone')) }

  useEffect(() => {
    let live = true
    const t = setTimeout(() => build({ ...rec, name: saved.name, placeholders: saved.placeholders }).then((g) => live && setGot(g),
      (e) => live && setGot({ dets: [], channels: [], errors: [], files: {}, fail: e.message })), 150)
    return () => { live = false; clearTimeout(t) }
  }, [rec, saved.name])   // eslint-disable-line react-hooks/exhaustive-deps
  const bad = useMemo(() => new Set((got?.errors || []).flatMap((e) => e.ids)), [got])
  const order = useMemo(() => new Map((got?.dets || []).map((d) => [d.id, d])), [got])
  // In the order they are numbered in the files.
  const dets = useMemo(() => (order.size === rec.detectors.length ? [...rec.detectors].sort((a, b) => (order.get(a.id)?.idx ?? 0) - (order.get(b.id)?.idx ?? 0)) : rec.detectors), [rec, order])

  /** Pressed: that one alone (again: none); ⌘/Ctrl adds or takes away; Shift, the detectors between. */
  const last = useRef(null)
  const pick = (id, e) => {
    if (id == null) { setPicked(new Set()); return }
    if (Array.isArray(id)) { setPicked(new Set(id)); return }
    if (e?.shiftKey && last.current) {
      const l = dets.map((d) => d.id), [a, b] = [l.indexOf(last.current), l.indexOf(id)].sort((x, y) => x - y)
      if (a >= 0) { setPicked(new Set([...picked, ...l.slice(a, b + 1)])); return }
    }
    last.current = id
    if (e?.metaKey || e?.ctrlKey) { const s = new Set(picked); if (!s.delete(id)) s.add(id); setPicked(s); return }
    setPicked(picked.size === 1 && picked.has(id) ? new Set() : new Set([id]))
  }

  const types = rec.types.map((t) => t.name), faced = isFaced(rec)
  const board = (id) => rec.boards.find((b) => b.id === id)
  const line = (k) => (r) => { const m = board(r.mg), z = m && board(m.to), c = z && board(z.to); return { mg: m && `${m.number} ${r.slot}`, zap: z && `${z.number} ${m.port}`, asad: z && `${z.asad ?? z.number}`, cobo: c && `${c.number}`, phi: order.get(r.id)?.phi?.toFixed(2),
    mate: mates(rec, r).map((d) => d.name).join(', '), pos: order.get(r.id)?.pos?.map((v) => v.toFixed(1)).join(', ') }[k] || '—' }
  const sheet = [
    { k: 'group', label: tr('si_group'), type: 'number', w: 60 }, { k: 'type', label: tr('si_type'), type: types, w: 80 }, { k: 'number', label: tr('si_number'), type: 'number', w: 70 },
    ...(faced ? [{ k: 'name', label: tr('si_c_name'), w: 150 }, { k: 'mate', label: tr('si_mate'), get: line('mate'), w: 210 }, { k: 'pos', label: 'x, y, z (mm)', get: line('pos'), w: 150 }] : [
    { k: 'ring_type', label: tr('si_ring'), type: rec.rings.map((r) => r.name), w: 130 }, { k: 'ring_number', label: tr('si_ring_number'), type: 'number', w: 70 }, { k: 'dee', label: 'dE/E', type: ['dE', 'E'], w: 64 },
    { k: 'phi_number', label: tr('si_phi_number'), type: 'number', w: 60 }, { k: 'phi', label: 'φ°', get: line('phi'), w: 60 }]),
    { k: 'mg', label: 'merging', get: line('mg'), w: 70 }, { k: 'zap', label: 'ZAP', get: line('zap'), w: 80 }, { k: 'asad', label: 'AsAd', get: line('asad'), w: 50 }, { k: 'cobo', label: 'CoBo', get: line('cobo'), w: 50 }]
  const n = (k, w = 90) => ({ k, label: tr(`si_c_${k}`), type: 'number', w }), s = (k, w = 120) => ({ k, label: tr(`si_c_${k}`), w })
  const tables = {
    rings: [s('name', 140), { ...s('shape'), type: ['Ring', 'Circular', 'Rectangular'] }, n('capacity', 70), n('radius'), n('z'), n('offset'), n('half')],
    db: [n('number', 70), n('thickness'), n('bias'), n('width'), n('height'), s('note', 200)],
    types: [s('name', 80), s('label', 90), s('merging', 140), s('zap', 160), n('junction', 80), n('ohmic', 80), s('slots', 100)],
    pins: [{ k: 'type', label: tr('si_type'), type: types, w: 80 }, s('pin', 80), n('jaget', 80), n('jch', 90), n('oaget', 80), n('och', 90), s('label', 280)],
  }
  /** A cell of a table; a ring or a type renamed takes along what goes by its name. */
  const cell = (t) => (i, k, v, row) => {
    const r = { ...rec, [t]: rec[t].map((x, j) => (j === i ? { ...x, [k]: v } : x)) }
    const swap = (list, f) => list.map((x) => (x[f] === row.name ? { ...x, [f]: v } : x))
    if (k === 'name' && rec[t].filter((x) => x.name === row.name).length === 1 && row.name) {
      if (t === 'rings') r.detectors = swap(rec.detectors, 'ring_type')
      if (t === 'types') { r.detectors = swap(rec.detectors, 'type'); r.boards = swap(rec.boards, 'type'); r.pins = swap(rec.pins, 'type') }
    }
    change(r)
  }
  const cutLine = (t) => (i, row) => {
    const used = { rings: () => rec.detectors.some((d) => d.ring_type === row.name), db: () => rec.detectors.some((d) => Number(d.number) === Number(row.number) && Number(row.number)),
      types: () => [...rec.detectors, ...rec.boards].some((x) => x.type === row.name), pins: () => rec.boards.some((b) => b.type === row.type && b.port === row.pin) }[t]()
    if (used) api.setNote(tr('si_in_use'))
    else change({ ...rec, [t]: rec[t].filter((_, j) => j !== i) })
  }
  const add = { rings: { name: '', shape: 'Ring', capacity: 12, radius: 0, z: 0, offset: 0, half: 10 }, types: { name: '', label: '', merging: '', zap: '', junction: 0, ohmic: 0, slots: 'A,B' }, pins: { type: types[0], pin: '', label: '', jaget: 0, jch: 0, oaget: 0, och: 0 },
    db: { number: Math.max(0, ...rec.db.map((d) => Number(d.number) || 0)) + 1, thickness: 1000, bias: 0, width: 40.3, height: 75, note: '' } }

  const files = got?.files || {}, ready = Object.keys(files).length > 0
  return (
    <div className="av-view si-view" onKeyDown={(e) => { if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key === 'z' && !/INPUT|TEXTAREA/.test(e.target.tagName)) { e.preventDefault(); undo() } }}>
      <div className="av-bar">
        <span className="rl-pair">{VIEWS.map((v) => <button key={v} type="button" className={`rl-btn${v === view ? ' on' : ''}`} aria-pressed={v === view} onClick={() => setView(v)}>{tr(`si_v_${v}`)}</button>)}</span>
        <span className="av-path" />
        {got?.errors.length ? <button type="button" className="rl-btn si-bad" onClick={() => setPicked(new Set())}>{tr('si_errors_n', got.errors.length)}</button> : null}
        <IconButton icon="arrow-counter-clockwise" title={tr('si_undo')} disabled={!past.length} onClick={undo} />
        <IconButton icon="download" title={tr(ready ? 'si_zip' : 'si_zip_not')} disabled={!ready} onClick={() => zip(saved).catch((e) => api.setNote(e.message))} />
      </div>
      <div className="si-main">
        <div className="si-body">
          {view === 'wires' && <Board rec={rec} picked={picked} bad={bad} onPick={pick} onPort={(b, p) => change(connect(rec, dets.filter((d) => picked.has(d.id)).map((d) => d.id).concat(rec.boards.filter((x) => picked.has(x.id)).map((x) => x.id)), b, p), tr('si_wired', nameOf(b)))} />}
          {view === 'place' && faced && <Faces rec={rec} dets={got?.dets || []} picked={picked} bad={bad} onPick={pick} onSeat={(id, s) => change(addCsi(rec, [id], s))} />}
          {view === 'place' && !faced && <Place rec={rec} dets={got?.dets || []} picked={picked} bad={bad} onPick={pick} onPlace={(id, c) => change(patch(rec, [id], c))} />}
          {view === 'sheet' && <Grid rows={dets} cols={sheet} idOf={(d) => d.id} picked={picked} bad={bad} onPick={pick}
            onCell={(_, k, v, r) => change(patch(rec, picked.has(r.id) ? [...picked].filter((id) => !board(id)) : [r.id], { [k]: v }))} onDrop={(_, r) => change(drop(rec, [r.id]))} />}
          {view === 'channels' && <Channels rec={rec} got={got} picked={picked} onPick={pick} />}
          {view === 'tables' && Object.keys(tables).filter((t) => !faced || t !== 'rings').map((t) => (
            <section key={t} className="si-table"><h4>{tr(`si_t_${t}`)}</h4><p className="rl-hint">{tr(`si_t_${t}_hint`)}</p>
              <Grid rows={rec[t]} cols={tables[t]} onCell={cell(t)} onDrop={cutLine(t)} onAdd={() => change({ ...rec, [t]: [...rec[t], add[t]] })} /></section>))}
          {view === 'files' && (ready ? Object.entries(files).map(([name, text]) => (
            <details key={name} className="si-file" open={name === 'board_mapping.txt'}><summary>{name}</summary><pre>{text}</pre></details>))
            : <p className="av-say">{tr('si_zip_not')}</p>)}
        </div>
        {view !== 'tables' && view !== 'files' && <Side rec={rec} got={got} picked={picked} setPicked={setPicked} change={change} />}
      </div>
    </div>
  )
}
