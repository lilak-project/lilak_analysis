/** Beside the board: what is picked, its values typed once for all of it — or, nothing picked, what
 *  the mapping holds, what is still wrong, and making more. */
import { useState } from 'react'
import { tr } from 'lilak-ui/i18n.jsx'
import Select from 'lilak-ui/components/Select.jsx'
import { Cell } from './Grid.jsx'
import { detName, boardName } from './Board.jsx'
import { addBoard, addCsi, addDetectors, addOnFace, autoWire, countUp, crystals, drop, isFaced, kindOf, mates, num, patch, portsOf, pushOut, unwire } from './wiring.js'

const uniq = (list) => [...new Set(list)]
const F = ({ label, children }) => <label className="si-f"><span>{label}</span>{children}</label>

/** One of build()'s errors in words. */
export function errText(e, rec) {
  const d = rec.detectors.find((x) => x.id === e.ids[0]), b = rec.boards.find((x) => x.id === e.ids[1])
  const other = rec.detectors.find((x) => x.id === e.ids[1])
  const arg = { no_type: e.type, no_db: e.number, bad_slot: e.slot, bad_pin: e.pin, no_zap: b && boardName(b), no_cobo: b && boardName(b),
    dup_phi: `φ${e.phi}`, dup_ch: `CoBo ${e.cobo} AsAd ${e.asad}` }[e.code]
  return `${e.idx} ${d ? detName(d) : ''}: ${tr(`si_e_${e.code}`, arg ?? '', other ? detName(other) : '')}`
}

export default function Side({ rec, got, picked, setPicked, change }) {
  const types = rec.types.map((t) => t.name), rings = rec.rings.map((r) => r.name)
  const [type, setType] = useState('')
  const [n, setN] = useState(1)
  const [mm, setMm] = useState(0)
  const faced = isFaced(rec)
  const t = types.includes(type) ? type : types[0]
  const dets = rec.detectors.filter((d) => picked.has(d.id)), boards = rec.boards.filter((b) => picked.has(b.id))
  const ids = [...picked], x6 = dets.filter((d) => !d.of), csi = dets.filter((d) => d.of)
  const set = (which, k, v) => change(patch(rec, which.map((x) => x.id), { [k]: v }))
  // A value they share is shown; several, a hint that typing one gives it to all.
  const cell = (which, k, kind, label) => {
    const vals = uniq(which.map((x) => x[k] ?? ''))
    return <F key={k} label={label}><Cell value={vals.length === 1 ? vals[0] : ''} type={kind} placeholder={vals.length > 1 ? tr('si_many') : ''} onChange={(v) => set(which, k, v)} /></F>
  }
  /** One of the three numbers of pos or rot, for all picked X6. */
  const axis = (k, i, label) => {
    const vals = uniq(x6.map((x) => x[k]?.[i] ?? ''))
    return <F key={k + i} label={label}><Cell value={vals.length === 1 ? vals[0] : ''} type="number" placeholder={vals.length > 1 ? tr('si_many') : ''}
      onChange={(v) => v !== '' && change({ ...rec, detectors: rec.detectors.map((d) => (x6.includes(d) ? { ...d, [k]: [0, 1, 2].map((j) => (j === i ? v : num(d[k]?.[j]))) } : d)) })} /></F>
  }
  const up = (k) => (dets.length > 1 ? <button type="button" className="rl-btn" title={tr('si_count_up_hint')} onClick={() => change(countUp(rec, ids, k))}>{tr('si_count_up')}</button> : null)

  if (!ids.length) {
    const count = (k) => rec.boards.filter((b) => b.kind === k).length
    return (
      <aside className="si-side">
        <h4>{tr('si_holds')}</h4>
        <p className="rl-hint">{tr('si_holds_line', rec.detectors.length, count('merging'), count('zap'), count('cobo'), got?.channels.length ?? 0)}</p>
        <h4>{tr('si_add')}</h4>
        <F label={tr('si_type')}><Select className="rl-in" aria-label={tr('si_type')} value={t} onChange={(e) => setType(e.target.value)}>{types.map((x) => <option key={x}>{x}</option>)}</Select></F>
        <div className="si-btns">
          {!faced && <input className="rl-in si-n" type="number" min="1" max="99" aria-label={tr('si_count')} value={n} onChange={(e) => setN(e.target.value)} />}
          <button type="button" className="rl-btn" onClick={() => { if (faced) { const [r, id] = addOnFace(rec, 'X6'); change(r); setPicked(new Set([id])); return } const [r, made] = addDetectors(rec, t, Math.min(99, Math.max(1, num(n, 1))), rec.detectors.at(-1)); change(r); setPicked(new Set(made)) }}>+ {faced ? 'X6' : tr('si_detector')}</button>
          {['merging', 'zap', 'cobo'].map((k) => (
            <button key={k} type="button" className="rl-btn" onClick={() => { const [r, b] = addBoard(rec, k, t); change(r); setPicked(new Set([b.id])) }}>+ {{ merging: 'merging', zap: 'ZAP', cobo: 'CoBo' }[k]}</button>))}
        </div>
        <div className="si-btns"><button type="button" className="rl-btn" title={tr('si_auto_hint')} disabled={!rec.detectors.length} onClick={() => change(autoWire(rec), tr('si_auto_done'))}>{tr('si_auto')}</button></div>
        <h4>{tr('si_check')}</h4>
        {!got ? <p className="rl-hint">{tr('si_loading')}</p> : got.fail ? <p className="si-bad">{got.fail}</p>
          : !rec.detectors.length ? <p className="rl-hint">{tr('si_empty')}</p>
            : !got.errors.length ? <p className="si-ok">{tr('si_fine')}</p>
              : <><p className="si-bad">{tr('si_errors_n', got.errors.length)}</p>
                <ul className="si-errs">{got.errors.map((e, i) => <li key={i}><button type="button" className="rl-lnk" onClick={() => setPicked(new Set([e.ids[0]]))}>{errText(e, rec)}</button></li>)}</ul></>}
      </aside>
    )
  }
  const kind = boards.length && uniq(boards.map(kindOf)).length === 1 ? boards[0].kind : ''
  const free = rings.length && dets.length && dets.every((d) => num(rec.rings.find((r) => r.name === d.ring_type)?.capacity) === 0 || d.ring_type === 'Free')
  const g = dets.length === 1 && got?.dets?.find((d) => d.id === dets[0].id)
  return (
    <aside className="si-side">
      <h4>{ids.length === 1 ? (dets[0] ? detName(dets[0]) : boardName(boards[0])) : tr('si_picked_n', dets.length, boards.length)}</h4>
      {dets.length > 0 && <>
        {cell(dets, 'type', types, tr('si_type'))}
        {cell(dets, 'number', 'number', tr('si_number'))}{up('number')}
        {cell(dets, 'group', 'number', tr('si_group'))}
        {!faced && <>
        {cell(dets, 'ring_type', rings, tr('si_ring'))}
        {cell(dets, 'ring_number', 'number', tr('si_ring_number'))}
        {cell(dets, 'dee', ['dE', 'E'], 'dE / E')}
        {cell(dets, 'phi_number', 'number', tr('si_phi_number'))}{up('phi_number')}
        {free && cell(dets, 'phi_center', 'number', tr('si_phi_center'))}
        {cell(dets, 'phi_half', 'number', tr('si_phi_half'))}
        {cell(dets, 'det_r', 'number', tr('si_det_r'))}
        {cell(dets, 'det_z', 'number', tr('si_det_z'))}
        </>}
        {faced && dets.length === 1 && cell(dets, 'name', undefined, tr('si_c_name'))}
        {faced && x6.length > 0 && !csi.length && <>
          {['x', 'y', 'z'].map((a, i) => axis('pos', i, `${a} (mm)`))}
          {['x', 'y', 'z'].map((a, i) => axis('rot', i, tr('si_rot', a)))}
          <div className="si-btns" title={tr('si_push_hint')}>
            <input className="rl-in si-n" type="number" step="any" aria-label={tr('si_push')} value={mm} onChange={(e) => setMm(e.target.value)} /> mm
            <button type="button" className="rl-btn" disabled={!num(mm)} onClick={() => change(pushOut(rec, x6.map((d) => d.id), new Map((got?.dets || []).map((d) => [d.id, d])), num(mm)))}>{tr('si_push')}</button>
          </div></>}
        {faced && dets.length === 1 && <F label={tr('si_mate')}><span className="si-btns">{mates(rec, dets[0]).map((d) => (
          <button key={d.id} type="button" className="rl-btn" onClick={() => setPicked(new Set([d.id]))}>{d.of ? `CsI ${d.seat}` : d.name}</button>))}</span></F>}
        {x6.some((d) => d.pos && crystals(rec, d.id).length < 2) && <button type="button" className="rl-btn" onClick={() => change(addCsi(rec, x6.map((d) => d.id)))}>{tr('si_csi_in')}</button>}
        {x6.some((d) => crystals(rec, d.id).length) && <button type="button" className="rl-btn" onClick={() => change(drop(rec, x6.flatMap((d) => crystals(rec, d.id).map((c) => c.id))))}>{tr('si_csi_out')}</button>}
        {g && <p className="rl-hint">{g.pos ? tr('si_works_out_xyz', g.idx, g.pos.map((v) => v.toFixed(1)).join(', '), g.phi.toFixed(2)) : tr('si_works_out', g.idx, g.phi.toFixed(2), g.radius, g.z)}</p>}
      </>}
      {kind && !dets.length && <>
        {cell(boards, 'number', 'number', tr('si_board_number'))}
        {kind === 'zap' && cell(boards, 'asad', 'number', 'AsAd')}
        {kind !== 'cobo' && cell(boards, 'type', types, tr('si_type'))}
        {boards.length === 1 && <F label={tr('si_ports_off')}>
          <span className="rl-pair">{portsOf(rec, boards[0]).map((p) => {
            const off = boards[0].off || [], is = off.includes(p)
            return <button key={p} type="button" className={`rl-btn${is ? ' on' : ''}`} aria-pressed={is} onClick={() => set(boards, 'off', is ? off.filter((x) => x !== p) : [...off, p])}>{p.replace('PIN', '')}</button>
          })}</span></F>}
      </>}
      <div className="si-btns">
        <button type="button" className="rl-btn" onClick={() => change(unwire(rec, ids))}>{tr('si_unwire')}</button>
        <button type="button" className="rl-btn rl-del" onClick={() => { change(drop(rec, ids)); setPicked(new Set()) }}>{tr('si_drop')}</button>
      </div>
      <p className="rl-hint">{tr(boards[0]?.kind === 'cobo' ? 'si_hint_cobo' : 'si_hint_wire')}</p>
    </aside>
  )
}
