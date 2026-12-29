/** The detectors of a box round the beam (AToM-X), unfolded and seen from inside: the bottom in the
 *  middle with the beam going up the page, the sides folded out left (+x) and right, the end the beam
 *  leaves by above. To scale. A card is an X6 with its number in the files, its thick edge the
 *  connector's; the two squares in it are the CsI behind, an empty one pressed is filled. */
import { useMemo } from 'react'
import { tr } from 'lilak-ui/i18n.jsx'
import { num, crystals } from './wiring.js'
import { detName } from './Board.jsx'

const LONG = 39, WIDE = 21.65, PITCH = 45.2, GAP = 10      // mm: half a wafer, one X6 to the next, between faces
// A direction in space → on the page, for each face.
const PAGE = { bottom: ([x, , z]) => [-x, -z], left: ([, y, z]) => [-y, -z], right: ([, y, z]) => [y, -z], end: ([x, y]) => [-x, -y] }
const faceOf = ([x, y, z]) => (y < -0.9 ? 'bottom' : x > 0.9 ? 'left' : x < -0.9 ? 'right' : z > 0.3 && Math.abs(y) < 0.3 ? 'end' : null)

/** { cards: [{ id, x, y, hw, hh, to: page direction away from the connector }], box, others: [ids that face no side drawn] } */
export function unfold(stands) {
  const cards = [], others = []
  for (const s of stands) {
    const face = s.n && faceOf(s.n)
    if (!face) { others.push(s.id); continue }
    const to = PAGE[face](s.up).map(Math.round), flat = Math.abs(to[0]) > 0
    cards.push({ id: s.id, face, s, to, hw: flat ? LONG : WIDE, hh: flat ? WIDE : LONG })
  }
  const on = (...f) => cards.filter((c) => f.includes(c.face)), min = (l, fn, d = 0) => (l.length ? Math.min(...l.map(fn)) : d)
  const edge = -min(on('bottom'), (c) => -Math.abs(c.s.pos[0]) - c.hw) + GAP            // where the sides are folded
  const low = min(on('left', 'right'), (c) => c.s.pos[1] - c.hw)
  for (const c of on('bottom')) [c.x, c.y] = PAGE.bottom(c.s.pos)
  for (const c of on('left', 'right')) { c.y = -c.s.pos[2]; c.x = (edge + c.s.pos[1] - low) * (c.face === 'left' ? -1 : 1) }
  const top = min(on('bottom', 'left', 'right'), (c) => c.y - c.hh) - 2 * GAP, foot = min(on('end'), (c) => c.s.pos[1] - c.hh)
  // The corner ones stand aslant: laid flat beside those they join.
  for (const row of Object.values(Object.groupBy(on('end'), (c) => c.s.pos[1].toFixed(0)))) {
    row.sort((a, b) => b.s.pos[0] - a.s.pos[0]).forEach((c, i) => { c.x = (i - (row.length - 1) / 2) * PITCH; c.y = top - (c.s.pos[1] - foot) })
  }
  const l = min(cards, (c) => c.x - c.hw), t = min(cards, (c) => c.y - c.hh), r = -min(cards, (c) => -c.x - c.hw), b = -min(cards, (c) => -c.y - c.hh)
  return { cards, others, top, box: [l - 8, t - 20, r - l + 16, b - t + 40] }
}

export default function Faces({ rec, dets, picked, bad, onPick, onSeat }) {
  const stands = useMemo(() => new Map(dets.map((d) => [d.id, d])), [dets])
  const x6 = rec.detectors.filter((d) => !d.of)
  const { cards, others, box, top } = useMemo(() => unfold(rec.detectors.filter((d) => !d.of).map((d) => stands.get(d.id) || { id: d.id })), [rec, stands])
  if (!dets.length) return <p className="av-say">{tr('si_loading')}</p>
  const byId = new Map(rec.detectors.map((d) => [d.id, d]))
  // Not wired yet is pale, not wrong; red is left for what cannot be.
  const cls = (d) => `si-det${d.of ? ' de' : ''}${picked.has(d.id) ? ' on' : ''}${!d.mg ? ' loose' : bad.has(d.id) ? ' bad' : ''}`
  const press = (d) => ({ onClick: (e) => { e.stopPropagation(); onPick(d.id, e) } })
  const label = (face, words) => { const l = cards.filter((c) => c.face === face); return l.length ? { x: l.reduce((n, c) => n + c.x, 0) / l.length, y: face === 'bottom' ? box[1] + box[3] - 8 : Math.min(...l.map((c) => c.y - c.hh)) - 8, words } : null }
  return (
    <div className="si-place" onClick={() => onPick(null)}>
      <svg viewBox={box.join(' ')} style={{ maxWidth: Math.max(420, 1.7 * box[2]) }}>
        {[label('end', tr('si_face_end')), label('left', tr('si_face_left')), label('right', tr('si_face_right')), label('bottom', tr('si_face_bottom'))].filter(Boolean)
          .map((l) => <text key={l.words} x={l.x} y={l.y} className="si-deg">{l.words}</text>)}
        <text x={box[0] + 50} y={top - 12} className="si-deg">{tr('si_beam_up')}</text>
        {cards.map(({ id, x, y, hw, hh, to }) => {
          const d = byId.get(id), g = stands.get(id), have = Object.fromEntries(crystals(rec, id).map((c) => [num(c.seat), c]))
          const flat = hw > hh, [a, b] = flat ? [13, 17] : [17, 13]                    // half a CsI square, on the page
          const mate = Object.values(have).some((c) => picked.has(c.id))
          const [ex, ey] = [x - to[0] * (hw - 2), y - to[1] * (hh - 2)]                // the connector's edge
          return (
            <g key={id}>
              <g className={`${cls(d)}${mate ? ' mate' : ''}`} {...press(d)}>
                <rect x={x - hw} y={y - hh} width={2 * hw} height={2 * hh} rx="3">
                  <title>{`${g.idx} · ${detName(d)} · (${g.pos.map((v) => v.toFixed(1)).join(', ')}) mm`}</title></rect>
                <line x1={ex - (flat ? 0 : hw - 5)} x2={ex + (flat ? 0 : hw - 5)} y1={ey - (flat ? hh - 5 : 0)} y2={ey + (flat ? hh - 5 : 0)} />
                <text x={x} y={y}>{g.idx}</text>
              </g>
              {[1, 2].map((s) => {
                const c = have[s], k = s === 1 ? 21 : -21, cx = x + to[0] * k, cy = y + to[1] * k
                const r = <rect x={cx - a} y={cy - b} width={2 * a} height={2 * b} rx="2"><title>{c ? `${stands.get(c.id)?.idx ?? ''} · ${detName(c)}` : tr('si_seat_fill', `${d.name}-${s}`)}</title></rect>
                return c ? <g key={s} className={`${cls(c)}${picked.has(id) ? ' mate' : ''}`} {...press(c)}>{r}</g>
                  : <g key={s} className="si-seat" onClick={(e) => { e.stopPropagation(); onSeat(id, s) }}>{r}</g>
              })}
            </g>
          )
        })}
      </svg>
      <div className="si-rings">
        <div className="rl-hint">{tr('si_faces_hint')}</div>
        {Object.entries(Object.groupBy(rec.detectors, (d) => d.gname || '—')).map(([g, list]) => (
          <button key={g} type="button" className="rl-btn" onClick={(e) => { e.stopPropagation(); onPick(list.map((d) => d.id)) }}>{g} <span className="rl-hint">{tr('si_n', list.length)}</span></button>))}
        <button type="button" className="rl-btn" onClick={(e) => { e.stopPropagation(); onPick(x6.map((d) => d.id)) }}>{tr('si_all_si')}</button>
        <button type="button" className="rl-btn" onClick={(e) => { e.stopPropagation(); onPick(rec.detectors.filter((d) => d.of).map((d) => d.id)) }}>{tr('si_all_csi')}</button>
        {others.length > 0 && <><div className="rl-hint">{tr('si_not_drawn')}</div>
          {others.map((id) => <button key={id} type="button" className="rl-btn" onClick={(e) => { e.stopPropagation(); onPick(id, e) }}>{detName(byId.get(id))}</button>)}</>}
      </div>
    </div>
  )
}
