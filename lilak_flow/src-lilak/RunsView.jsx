import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { RackTable, RackRow, useColumnWidths } from 'racklist'
import { tr } from 'lilak-ui/i18n.jsx'
import { listRuns, getRun } from './api.js'
import { hitIn, startPick } from './pick.js'

// The run log tab: every Init and Run done here (the backend's runs/<rid>.log), the last first.
// As a rack list: a click picks a run (the menu acts on the picked ones), a right click opens its output; while one still runs, the list asks again.
const COLS = [
  { k: 'chk', label: '', w: 26, fix: true },
  { k: 'num', label: '#', w: 40, fix: true },
  { k: 'when', label: 'av_runs_c_when', w: 150 },
  { k: 'file', label: 'av_runs_c_file', w: 260, min: 120 },
  { k: 'mode', label: 'av_runs_c_mode', w: 56 },
  { k: 'state', label: 'av_runs_c_state', w: 90 },
  { k: 'events', label: 'av_runs_c_events', w: 110, num: true },
  { k: 'secs', label: 'av_runs_c_secs', w: 70, num: true },
]
/** The list as last read: the menu's buttons find the picked runs in it. */
export let lastRuns = []
export const nameOf = (r) => (r.id || r.path || '').split('/').pop()
export const evText = (r) => (r.events == null ? '' : r.total ? `${r.events} / ${r.total}` : String(r.events))
export const Mode = ({ r }) => <span className={`av-rmode ${r.mode}`}>{r.mode === 'run' ? 'Run' : r.mode === 'init' ? 'Init' : '?'}</span>
export const State = ({ r }) => <span className={`av-rstate ${r.state}`}>{tr(`av_runs_st_${r.state}`)}</span>

/** One run's output in an editor tab. */
export const openRun = (api, r) => api.openEdit({ id: `runlog:${r.rid}`, kind: 'runlog', who: r.rid,
  label: `${r.mode === 'run' ? 'Run' : 'Init'} ${r.start.slice(11, 16)} · ${nameOf(r)}` })

export default function RunsView({ api }) {
  const [runs, setRuns] = useState(null)
  const [err, setErr] = useState('')
  useEffect(() => { startPick(api); return () => startPick(api) }, [])   // eslint-disable-line react-hooks/exhaustive-deps
  const look = useCallback(() => listRuns().then((l) => { lastRuns = l; setRuns(l); setErr('') }, (e) => setErr(e.message)), [])
  useEffect(() => { look() }, [look])
  const going = (runs || []).some((r) => r.state === 'running')
  useEffect(() => {
    if (!going) return undefined
    const t = setInterval(() => document.hidden || look(), 3000)
    return () => clearInterval(t)
  }, [going, look])
  const { drag, sized } = useColumnWidths('lilak_flow.runs.cols', COLS)
  const cols = sized(COLS.map((c) => ({ ...c, label: c.label && tr(c.label) })), Infinity)
  const q = String(api.query || '').trim().toLowerCase()
  const shown = (runs || []).filter((r) => !q || `${r.path} ${r.mode} ${r.state} ${r.start}`.toLowerCase().includes(q))
  const open = (r) => openRun(api, r)
  const ids = shown.map((r) => r.rid)
  return (
    <div className="av-dirs av-runs">
      <div className="av-dirs-bar">
        <span className="av-tag">{tr('av_runs_count', shown.length)}</span>
        <button type="button" className="rl-btn" onClick={look}>{tr('av_runs_again')}</button>
      </div>
      <RackTable cols={cols} onDrag={drag('')}>
        {shown.map((r, i) => (
          <RackRow key={r.rid} cols={cols} className={`rl-hit${api.picked?.has(r.rid) ? ' on' : ''}`} onClick={(e) => hitIn(api, ids, i, e.shiftKey)}
            onContextMenu={(e) => { e.preventDefault(); open(r) }}
            cell={{ chk: <input type="checkbox" checked={!!api.picked?.has(r.rid)} readOnly tabIndex={-1} />, num: i + 1, when: r.start,
              file: <span title={`${r.path}\n${tr('av_runs_hint')}`}>{nameOf(r)}<span className="av-file-path">{(r.id || '').replace(/^lilak:/, '').replace(':', '/').split('/').slice(0, -1).join('/')}</span></span>,
              mode: <Mode r={r} />, state: <State r={r} />, events: evText(r), secs: r.seconds == null ? '' : `${r.seconds} s` }} />
        ))}
      </RackTable>
      {err ? <div className="av-say">{err}</div> : runs && !shown.length ? <div className="av-say">{tr('av_runs_none')}</div> : null}
    </div>
  )
}
/** One run's output, in an editor pane: what it was, how it went, and root's words (the end of them). */
export function RunOut({ rid, api }) {
  const [r, setR] = useState(null)
  const [err, setErr] = useState('')
  // The end is where it says how it went: shown first, and followed while it runs (unless scrolled up).
  const box = useRef(null)
  const atEnd = useRef(true)
  useLayoutEffect(() => { if (box.current && atEnd.current) box.current.scrollTop = box.current.scrollHeight }, [r?.tail])
  useEffect(() => {
    let live = true, t
    const look = () => (document.hidden ? (t = setTimeout(look, 2000)) : getRun(rid).then((x) => {
      if (!live) return
      setR(x); setErr('')
      if (x.state === 'running') t = setTimeout(look, 2000)
    }, (e) => live && setErr(e.message)))
    look()
    return () => { live = false; clearTimeout(t) }
  }, [rid])
  if (err) return <div className="av-say">{err}</div>
  if (!r) return <div className="av-say">{tr('av_loading')}</div>
  return (
    <div className="av-runout">
      <div className="av-dirs-bar">
        <Mode r={r} /> <State r={r} />
        <span className="av-tag" title={r.path}>{nameOf(r)} · {r.start}{evText(r) ? ` · ${evText(r)} events` : ''}{r.seconds != null ? ` · ${r.seconds} s` : ''}</span>
        {r.id && <button type="button" className="rl-btn" onClick={() => api.openItem(r.id)}>{tr('av_runs_file')}</button>}
        {r.id && <button type="button" className="rl-btn" onClick={() => api.openTab({ id: `flow:${r.id}`, kind: 'view', view: 'flow', who: r.id, label: nameOf(r) })}>{tr('av_open_board')}</button>}
      </div>
      {r.errors?.length ? <pre className="av-runout-bad">{r.errors.join('\n')}</pre> : null}
      <pre className="av-runout-text" ref={box}
        onScroll={(e) => { const el = e.currentTarget; atEnd.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40 }}>{String(r.tail || '').replace(/\x1b\[[0-9;]*m/g, '')}</pre>
    </div>
  )
}
