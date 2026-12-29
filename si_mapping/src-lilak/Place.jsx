/** Where the detectors stand, seen along the beam: a circle for each ring (its name, number, dE or E),
 *  the innermost first, each detector an arc over the φ it covers (several at
 *  one angle share its thickness, so none hides another). The circles are spaced to be read,
 *  not to scale; a ring's r and z stand in its line. A ring with a count shows its free places: one
 *  pressed takes the picked detector. */
import { useMemo } from 'react'
import { tr } from 'lilak-ui/i18n.jsx'
import { num } from './wiring.js'
import { detName } from './Board.jsx'

const IN = 58, STEP = 44, THICK = 32
const at = (r, deg) => [r * Math.cos(deg * Math.PI / 180), -r * Math.sin(deg * Math.PI / 180)]
function arc(r, a, b, thick = THICK) {
  const big = b - a > 180 ? 1 : 0, q = r - thick, [x0, y0] = at(r, a), [x1, y1] = at(r, b), [x2, y2] = at(q, b), [x3, y3] = at(q, a)
  return `M${x0},${y0}A${r},${r} 0 ${big} 0 ${x1},${y1}L${x2},${y2}A${q},${q} 0 ${big} 1 ${x3},${y3}Z`
}
const spot = (g) => (((g.phi % 360) + 360) % 360).toFixed(3)

export default function Place({ rec, dets, picked, bad, onPick, onPlace }) {
  const rings = useMemo(() => {
    const of = new Map(dets.map((d) => [d.id, d])), out = new Map()
    for (const d of rec.detectors) {
      const g = of.get(d.id)
      if (!g) continue
      const key = [d.ring_type || 'Free', num(d.ring_number), d.dee].join('|')
      if (!out.has(key)) out.set(key, { key, d, r: g.radius, z: g.z, ring: (rec.rings || []).find((r) => r.name === d.ring_type), list: [] })
      out.get(key).list.push({ d, g })
    }
    for (const k of out.values()) {
      const same = Object.groupBy(k.list, (x) => spot(x.g))
      for (const l of Object.values(same)) l.forEach((x, i) => { x.i = i; x.of = l.length })
    }
    return [...out.values()].sort((a, b) => a.r - b.r || a.z - b.z)
  }, [rec, dets])
  const R = IN + STEP * rings.length + 26
  const one = picked.size === 1 ? rec.detectors.find((d) => picked.has(d.id)) : null
  return (
    <div className="si-place" onClick={() => onPick(null)}>
      <svg viewBox={`${-R} ${-R} ${2 * R} ${2 * R}`} style={{ maxWidth: Math.max(420, 2.4 * R) }}>
        {[0, 90, 180, 270].map((a) => { const [x, y] = at(R - 11, a); return <text key={a} x={x} y={y} className="si-deg">{a}°</text> })}
        <line x1={-IN + 20} x2={IN - 20} y1="0" y2="0" /><line y1={-IN + 20} y2={IN - 20} x1="0" x2="0" />
        {rings.map((k, i) => {
          const r = IN + STEP * (i + 1), cap = num(k.ring?.capacity), used = new Set(k.list.map(({ d }) => num(d.phi_number)))
          const half = num(k.ring?.half, 10)
          return (
            <g key={k.key}>
              <circle r={r - THICK / 2} />
              {k.ring?.name !== 'Free' && Array.from({ length: cap }, (_, n) => n).filter((n) => !used.has(n)).map((n) => {
                const c = num(k.ring.offset) + n * 360 / cap
                return (
                  <path key={n} d={arc(r, c - half, c + half)} className={`si-hole${one ? ' ready' : ''}`}
                    onClick={(e) => { if (!one) return; e.stopPropagation(); onPlace(one.id, { group: k.d.group, gname: k.d.gname, ring_type: k.d.ring_type, ring_number: k.d.ring_number, dee: k.d.dee, phi_number: n }) }}>
                    <title>{`${k.ring.name} φ${n}${one ? ` · ${tr('si_place_take')}` : ''}`}</title></path>
                )
              })}
              {k.list.map(({ d, g, i: nth, of }) => {
                const t = THICK / of, top = r - nth * t, [x, y] = at(top - t / 2, g.phi), wide = Math.max(2, (g.phi2 - g.phi1) / 2)
                return (
                  <g key={d.id} className={`si-det${d.dee === 'dE' ? ' de' : ''}${picked.has(d.id) ? ' on' : ''}${bad.has(d.id) ? ' bad' : ''}`}
                    onClick={(e) => { e.stopPropagation(); onPick(d.id, e) }}>
                    <path d={arc(top, g.phi - wide, g.phi + wide, t)}><title>{`${detName(d)} · φ${d.phi_number} ${g.phi.toFixed(2)}° (${g.phi1.toFixed(2)} ~ ${g.phi2.toFixed(2)})`}</title></path>
                    <text x={x} y={y}>{num(d.number) || '—'}</text>
                  </g>
                )
              })}
            </g>
          )
        })}
      </svg>
      <div className="si-rings">
        <div className="rl-hint">{tr('si_place_hint')}</div>
        {rings.map((k, i) => (
          <button key={k.key} type="button" className="rl-btn" onClick={(e) => { e.stopPropagation(); onPick(k.list.map(({ d }) => d.id)) }}>
            <b>{i + 1}</b> {k.d.ring_type || 'Free'} · {num(k.d.ring_number)} · {k.d.dee} <span className="rl-hint">{tr('si_ring_line', k.r, k.z, k.list.length)}</span>
          </button>
        ))}
      </div>
    </div>
  )
}
