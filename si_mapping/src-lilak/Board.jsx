/** The wiring as a flow, drawn with lilak flow's cards and lines: detector → merging → ZAP/AsAd → CoBo.
 *  A card pressed is picked and what it is wired to lights; with something picked, the free ports it
 *  fits light up, and one pressed takes it. */
import { useEffect, useMemo, useRef, useState } from 'react'
import { tr } from 'lilak-ui/i18n.jsx'
import { chain, kindOf, layout, plugged, takes, typeOfRec } from './wiring.js'

export const detName = (d) => [d.type, d.name, Number(d.number) ? `#${d.number}` : !d.name && '—'].filter(Boolean).join(' ')
export const boardName = (b) => ({ merging: `${b.type} merging ${b.number}`, zap: `ZAP ${b.number} · AsAd ${b.asad ?? b.number}`, cobo: `CoBo ${b.number}` }[b.kind])
export const nameOf = (x) => (kindOf(x) === 'detector' ? detName(x) : boardName(x))
const COLOUR = { detector: '#0d9488', merging: '#b45309', zap: '#b91c1c', cobo: '#2563eb' }

export default function Board({ rec, picked, bad, onPick, onPort }) {
  const box = useRef(null)
  const [room, setRoom] = useState(0)
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setRoom(Math.floor(e.contentRect.width)))
    ro.observe(box.current)
    return () => ro.disconnect()
  }, [])
  const { cards, lines, width, height } = useMemo(() => layout(rec, room), [rec, room])
  const ids = useMemo(() => [...picked], [picked])
  const lit = useMemo(() => (ids.length ? chain(rec, ids) : new Set()), [rec, ids])
  const on = (l) => lit.has(l.from) && lit.has(l.to)
  return (
    <div className="av-tbl" ref={box} onClick={() => onPick(null)}>
      <div className={`av-tbl-in${ids.length ? ' focused' : ''}`} style={{ width, height }}>
        {cards.map(({ id, x, y, w, rec: c, ports }) => {
          const kind = kindOf(c), busy = ports.length ? plugged(rec, c) : {}
          return (
            <div key={id} className={`av-node${lit.has(id) ? ' on' : ''}${picked.has(id) ? ' si-picked' : ''}${bad.has(id) ? ' bad' : ''}`}
              style={{ '--av-kind': COLOUR[kind], left: x, top: y, width: w }} onClick={(e) => e.stopPropagation()}>
              <button type="button" className="av-row av-head" aria-pressed={picked.has(id)} title={nameOf(c)} onClick={(e) => onPick(id, e)}>
                <span className="av-title">{nameOf(c)}</span>
                {kind === 'detector' && !c.name && <span className="av-tag">{c.dee} φ{c.phi_number}</span>}
                {kind !== 'cobo' && <i className="av-dot r" />}
              </button>
              {ports.map((p) => {
                const ready = takes(rec, ids, c, p).length > 0, off = c.off?.includes(p)
                const pin = kind === 'zap' && (rec.pins || []).find((q) => q.type === c.type && q.pin === p)
                return (
                  <button key={p} type="button" className={`av-row av-port${ready ? ' si-ready' : ''}${off ? ' si-off' : ''}`}
                    title={off ? tr('si_port_off') : ready ? tr('si_port_take') : pin?.label || undefined} onClick={(e) => (ready ? onPort(c, p) : onPick(id, e))}>
                    <span className="av-pt"><i className="av-dot l" />{kind === 'merging' ? `${tr('si_slot')} ${p}` : p}</span>
                    {!busy[p] && <span className="av-pt out si-free">{off ? tr('si_off') : tr('si_free')}</span>}
                  </button>
                )
              })}
              {kind === 'merging' && !typeOfRec(rec, c.type) && <div className="av-row av-sub">{tr('si_e_no_type', c.type)}</div>}
            </div>
          )
        })}
        <svg className="av-lines" width={width} height={height}>
          {[...lines.filter((l) => !on(l)), ...lines.filter(on)].map((l) => (
            <path key={l.from} d={l.d} className={on(l) ? 'on' : ''} />))}
        </svg>
      </div>
    </div>
  )
}
