/** Every channel of the electronics: a line an AGET, a cell a channel, filled where a strip is read. */
import { useMemo, useState } from 'react'
import { tr } from 'lilak-ui/i18n.jsx'
import { detName } from './Board.jsx'
import { mates } from './wiring.js'

const FPN = new Set([11, 22, 45, 56])
export default function Channels({ rec, got, picked, onPick }) {
  const [q, setQ] = useState('')
  const [lines, dets] = useMemo(() => {
    const m = new Map()
    for (const c of got?.channels || []) {
      const key = c.slice(0, 3).join(' ')
      if (!m.has(key)) m.set(key, { key, at: c.slice(0, 3), ch: {} })
      m.get(key).ch[c[3]] = c
    }
    const byId = new Map(rec.detectors.map((d) => [d.id, d]))
    return [[...m.values()].sort((a, b) => a.at[0] - b.at[0] || a.at[1] - b.at[1] || a.at[2] - b.at[2]), (got?.dets || []).map((d) => byId.get(d.id))]
  }, [rec, got])
  const words = (c) => { const d = dets[c[4]]; return !d ? '' : d.of ? tr('si_ch_csi', c[4], detName(d), mates(rec, d).map(detName).join('')) : d.name ? tr('si_ch_face', c[4], detName(d), tr(c[5] ? 'si_junction' : 'si_ohmic'), c[6]) : tr('si_ch_words', c[4], detName(d), d.phi_number, tr(c[5] ? 'si_junction' : 'si_ohmic'), c[6]) }
  const ask = q.trim().split(/[\s,]+/).filter(Boolean).map(Number)
  const hit = ask.length === 4 ? lines.find((l) => l.key === ask.slice(0, 3).join(' '))?.ch[ask[3]] : null
  return (
    <div className="si-ch">
      <div className="si-btns">
        <input className="rl-in rl-mono" placeholder="CoBo AsAd AGET ch" aria-label={tr('si_ch_find')} value={q} onChange={(e) => setQ(e.target.value)} />
        <span className={ask.length === 4 && !hit ? 'si-bad' : ''}>{ask.length !== 4 ? <span className="rl-hint">{tr('si_ch_hint')}</span> : hit ? words(hit) : tr('si_ch_none')}</span>
      </div>
      {!lines.length && <p className="rl-hint">{tr('si_ch_empty')}</p>}
      {lines.map((l, i) => (
        <div key={l.key}>
          {(i === 0 || lines[i - 1].at[1] !== l.at[1] || lines[i - 1].at[0] !== l.at[0]) && <h4>CoBo {l.at[0]} · AsAd {l.at[1]}</h4>}
          <div className="si-aget"><span className="rl-mono">AGET {l.at[2]}</span>
            {Array.from({ length: 68 }, (_, ch) => {
              const c = l.ch[ch], d = c && dets[c[4]]
              return <i key={ch} className={`${c ? (c[5] ? 'j' : 'o') : FPN.has(ch) ? 'f' : ''}${c && c[4] % 2 ? ' odd' : ''}${d && picked.has(d.id) ? ' on' : ''}${hit && c === hit ? ' hit' : ''}`}
                title={`${l.key} ${ch}${c ? ` · ${words(c)}` : FPN.has(ch) ? ' · FPN' : ''}`} onClick={d ? (e) => onPick(d.id, e) : undefined} />
            })}
          </div>
        </div>
      ))}
    </div>
  )
}
