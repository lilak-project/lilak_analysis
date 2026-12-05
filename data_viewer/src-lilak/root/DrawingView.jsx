/**
 * LKDataViewer, read only, in a dock panel (NEON): a LKDrawingGroup's groups as tabs (and sub-tabs, as deep as
 * they go), the drawings of the tab in sight as its canvas's pads (fDivX × fDivY), each drawn by
 * JSROOT the way LKDrawing::Draw does (drawings.js). A pad's ⤢ shows it alone; JSROOT's own menu
 * (right click) has log, grid, zoom and save as PNG. No event stepping or fitting: that needs LILAK running.
 */
import '../strings.js'
import { useEffect, useRef, useState } from 'react'
import { tr } from 'lilak-ui/i18n.jsx'
import { isGroup, isDrawing, membersOf, divisionOf, padOf } from '../drawings.js'

/** One pad: its objects one over the other. */
function Pad({ d, lib, onBig, big }) {
  const box = useRef(null)
  const [err, setErr] = useState('')
  useEffect(() => {
    let alive = true
    const el = box.current
    ;(async () => {
      try {
        await new Promise((r) => setTimeout(r, 30))   // JSROOT hides a canvas it measures too small
        if (!alive || !el) return
        lib.cleanup(el)
        const { draws, pad } = padOf(d)
        for (let i = 0; i < draws.length && alive; i++) {
          const { obj, opt } = draws[i]
          await lib.draw(el, obj, i === 0 && pad.length ? [opt, ...pad].filter(Boolean).join(';') : opt)
        }
      } catch (e) { if (alive) setErr(String(e?.message || e)) }
    })()
    const ro = new ResizeObserver(() => { if (el?.firstChild) lib.resize(el) })
    ro.observe(el)
    return () => { alive = false; ro.disconnect(); lib.cleanup(el) }
  }, [d, lib])
  return (
    <div className={`rv-pad${big ? ' big' : ''}`}>
      <button type="button" className="rv-padbtn" title={tr(big ? 'rv_pad_back' : 'rv_pad_big')} onClick={onBig}>{big ? '⤡' : '⤢'}</button>
      {err && <p className="ev-empty bad rv-err">{err}</p>}
      <div ref={box} className="rv-padbox" />
    </div>
  )
}

export default function DrawingView({ obj, lib }) {
  const [at, setAt] = useState([])        // the tab picked at each level
  const [big, setBig] = useState(-1)      // a pad shown alone
  useEffect(() => { setAt([]); setBig(-1) }, [obj])

  // Down the groups: each level whose members are groups is a row of tabs.
  const rows = []
  let g = obj
  for (let lv = 0; isGroup(g); lv++) {
    const kids = membersOf(g).filter(isGroup)
    if (!kids.length) break
    const i = Math.min(at[lv] ?? 0, kids.length - 1)
    rows.push({ lv, kids, i })
    g = kids[i]
  }
  const pads = isDrawing(g) ? [g] : membersOf(g).filter(isDrawing)
  const [x, y] = divisionOf(isGroup(g) ? g : null, pads.length)
  const pick = (lv, i) => { setAt((a) => [...a.slice(0, lv), i]); setBig(-1) }

  return (
    <div className="rv-dv">
      {rows.map(({ lv, kids, i }) => (
        <div key={lv} className={`rv-dvtabs lv${lv}`}>
          {kids.map((k, j) => (
            <button key={j} type="button" className={`neon-command small${j === i ? ' on' : ''}`} onClick={() => pick(lv, j)}>{k.name || k.fName || `#${j}`}</button>
          ))}
        </div>
      ))}
      {!pads.length ? <p className="ev-empty">{tr('rv_dv_empty')}</p>
        : big >= 0 && pads[big] ? (
          <div className="rv-pads one"><Pad key={`b${big}`} d={pads[big]} lib={lib} big onBig={() => setBig(-1)} /></div>
        ) : (
          <div className="rv-pads" style={{ gridTemplateColumns: `repeat(${x}, 1fr)`, gridTemplateRows: `repeat(${y}, 1fr)` }}>
            {pads.map((d, j) => <Pad key={j} d={d} lib={lib} onBig={() => setBig(j)} />)}
          </div>
        )}
    </div>
  )
}
