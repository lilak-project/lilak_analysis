/**
 * A run script's editor: in its top bar mode, events, seed and Run; the Run field follows the run, its input files
 * (detector and reaction, saved in place) and its label's runs from the project's ledger (replay,
 * output in data viewer). Each is its own field of the editor; a replay is followed by the Run field.
 */
import './strings.js'
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { tr } from 'lilak-ui/i18n.jsx'
import { press } from 'racklist'
import { edCtx } from './edctx.js'
import { sendToLilak, goFlow } from './toss.js'
import { loadInput, saveInput, startRun, runState, stopRun, listExecs, listRuns } from './api.js'

/** Per script: the mode picked, the run followed (rid, its state) and the last refusal. The bar's
 *  controls (RunBar) and the Run field (RunOut) are two places on screen, so they share this. */
const shared = new Map()
const subs = new Set()
const get = (id) => shared.get(id) || {}
const put = (id, o) => { shared.set(id, { ...get(id), ...o }); subs.forEach((f) => f()) }
const useShared = (id) => {
  useSyncExternalStore((cb) => { subs.add(cb); return () => subs.delete(cb) }, () => shared.get(id))
  return get(id)
}
const asked = new Set()
/** Follow run `rid` of script `id` until it ends; a newer follow replaces it. */
function follow(id, rid) {
  put(id, { rid, st: null, say: '' })
  const look = () => runState(rid).then((x) => {
    if (get(id).rid !== rid) return
    const was = get(id).st
    put(id, { st: x })
    if (!x.done) setTimeout(look, 1500)
    else if (was && !was.done) window.dispatchEvent(new CustomEvent('np-run-ended'))
  }).catch(() => {})
  look()
}
/** The last run started here for this script, once per page. */
function useRun(id) {
  useEffect(() => {
    if (asked.has(id)) return
    asked.add(id)
    listExecs().then((l) => { const r = l.find((x) => x.id === id); if (r && !get(id).rid) follow(id, r.rid) }).catch(() => {})
  }, [id])
  return useShared(id)
}
const modeOf = (s, mode) => {
  const modes = s.modes || []
  // Unless picked: flat, else the first that runs here (as the backend's default).
  const m = mode || (modes.find((x) => x.mode === 'flat' && x.runnable) || modes.find((x) => x.runnable) || modes[0])?.mode
  return modes.find((x) => x.mode === m) || { mode: m }
}

/** data viewer cannot open these files yet: the button stays, off, saying so. */
/** Send to LILAK: a flat output becomes a lilak flow file that reads it, opened there (toss.js). */
export function SendLilak({ r, always = false }) {
  const [say, setSay] = useState('')
  const ok = /\.flat\.root$/.test(r?.output_path || '')
  if (!ok && !always) return null
  const go = () => { setSay(tr('np_send_making')); sendToLilak(r, goFlow).then(() => setSay(''), (e) => setSay(e.message)) }
  return (<>
    <button type="button" className="rl-btn np-send" disabled={!ok} title={tr(ok ? 'np_send_hint' : 'np_send_off')} {...press(go)}>{tr('np_send')}</button>
    {say ? <span className="rl-hint">{say}</span> : null}
  </>)
}
export const ViewerOff = () => <button type="button" className="rl-btn" disabled title={tr('np_viewer_off')}>{tr('np_open_viewer')}</button>
export const fmtSize = (n) => (n == null ? '' : n > 1e9 ? `${(n / 1e9).toFixed(1)} GB` : n > 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.ceil(n / 1e3)} kB`)
const base = (p) => String(p || '').split('/').pop()
/** A run's files, from its ledger line: what went in (detector, reaction), what came out (and its size). */
export const InFiles = ({ r }) => (
  <span className="rl-mono np-files" title={`${r.detector || ''}\n${r.reaction || ''}`}>{[base(r.detector), base(r.reaction)].filter(Boolean).join(' · ')}</span>
)
export const OutFile = ({ r }) => (r.output
  ? <span className={`rl-mono np-files${r.exists ? '' : ' np-gone'}`} title={r.output_path || r.output}>{r.output}{r.exists ? ` (${fmtSize(r.size)})` : ` — ${tr('np_out_gone')}`}</span>
  : <span className="rl-hint">{tr('np_out_none')}</span>)

export function Status({ st }) {
  if (!st) return null
  if (!st.done) return <span className="np-st run">{tr('np_running', st.run, st.events, st.progress, st.remain)}</span>
  if (st.stopped) return <span className="np-st bad">{tr('np_stopped')}</span>
  return st.ok ? <span className="np-st ok">{tr('np_done_ok', st.run, st.seconds)}</span>
    : <span className="np-st bad">{tr('np_done_bad', st.returncode)}</span>
}

/** One of a few, from a menu drawn in the page (as note's mode): no `<select>`, whose closing ate the next click. */
export function MenuPick({ value, items, onPick, label, off, show = (k) => k }) {
  const [open, setOpen] = useState(false)
  const box = useRef(null)
  useEffect(() => {
    if (!open) return undefined
    const shut = () => setOpen(false)
    const away = (e) => { if (!box.current?.contains(e.target)) shut() }
    document.addEventListener('pointerdown', away, true)
    window.addEventListener('blur', shut)
    return () => { document.removeEventListener('pointerdown', away, true); window.removeEventListener('blur', shut) }
  }, [open])
  return (
    <span className="np-pick" ref={box} onKeyDown={(e) => { if (e.key === 'Escape') setOpen(false) }}>
      <button type="button" className="rl-in np-pick-btn" disabled={off} aria-haspopup="listbox" aria-expanded={open} aria-label={label}
        title={label} {...press(() => setOpen(!open))}>{show(value)} ▾</button>
      {open ? (
        <span className="np-pick-menu" role="listbox" aria-label={label}>
          {items.map(([k, hint]) => (
            <button key={k} type="button" role="option" aria-selected={k === value} title={hint}
              className={`rl-btn${k === value ? ' on' : ''}`} {...press(() => { setOpen(false); if (k !== value) onPick(k) })}>{show(k)}</button>
          ))}
        </span>
      ) : null}
    </span>
  )
}

/** In the editor's top bar: mode, events, seed, Run (stop while it runs). */
export function RunBar({ s }) {
  const { st, mode } = useRun(s.id)
  const m = modeOf(s, mode)
  const [events, setEvents] = useState('')
  const [seed, setSeed] = useState('')
  const [sure, setSure] = useState(false)
  const going = st && !st.done
  const go = () => startRun({ id: s.id, mode: m.mode, events, seed }).then((r) => follow(s.id, r.rid), (e) => put(s.id, { say: e.message }))
  return (
    <span className="np-acts">
      <MenuPick value={m.mode} label={tr('np_mode')} off={going || (s.modes || []).length < 2} onPick={(k) => put(s.id, { mode: k })}
        items={(s.modes || []).map((x) => [x.mode, tr(`np_mode_${x.mode}`)])} />
      <input className="rl-in np-num" inputMode="numeric" value={events} placeholder={m.events ?? ''} title={tr('np_events')} aria-label={tr('np_events')}
        onChange={(e) => setEvents(e.target.value.replace(/\D/g, ''))} disabled={going || !m.runnable} />
      <input className="rl-in np-num" inputMode="numeric" value={seed} placeholder={tr('np_seed')} title={tr('np_seed')} aria-label={tr('np_seed')}
        onChange={(e) => setSeed(e.target.value.replace(/\D/g, ''))} disabled={going || !m.runnable} />
      {going ? (
        <button type="button" className={`rl-btn rl-swap${sure ? ' rl-danger' : ''}`} onMouseLeave={() => setSure(false)}
          {...press(() => (sure ? stopRun(st.rid).then(() => setSure(false)) : setSure(true)))}>{sure ? tr('np_stop_sure') : tr('np_stop')}</button>
      ) : (
        <button type="button" className="rl-btn np-go" disabled={!m.runnable} title={tr('np_run_hint')} {...press(go)}>{tr('np_run')}</button>
      )}
      {/* The run followed here, ended well with a flat output: on to lilak flow (toss.js). */}
      <SendLilak always r={st?.done && st.ok && st.output ? { project: s.project, run: st.run, label: st.label,
        output_path: `${s.path.replace(/\/[^/]+$/, '')}/${st.output}` } : null} />
    </span>
  )
}

/** The Run field: the run followed (status, output, log), or the terminal command for viewer and handle. */
export function RunOut({ s }) {
  const { st, mode, say } = useRun(s.id)
  const m = modeOf(s, mode)
  const box = useRef(null)
  const atEnd = useRef(true)
  useLayoutEffect(() => { if (box.current && atEnd.current) box.current.scrollTop = box.current.scrollHeight }, [st?.tail])
  const dir = s.path.replace(/\/[^/]+$/, '')
  return (
    <div className="np-runbox">
      {!m.runnable ? (
        <p className="rl-msg">{tr('np_not_runnable')} <code className="rl-mono np-cmd">{`cd ${dir} && ./${s.path.split('/').pop()}${s.multi ? ` ${m.mode}` : ''}`}</code></p>
      ) : null}
      {say ? <p className="rl-msg np-bad">{say}</p> : null}
      {st ? (
        <div className="np-runline">
          <Status st={st} />
          {st.ok && st.output ? <><span className="rl-hint">{tr('np_out')}</span><span className="rl-mono np-files" title={`${dir}/${st.output}`}>{st.output}</span><ViewerOff /></> : null}
        </div>
      ) : m.runnable && !say ? <span className="rl-hint">{tr('np_run_idle')}</span> : null}
      {st ? <pre className="np-tail" ref={box} onScroll={(e) => { const el = e.currentTarget; atEnd.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40 }}>
        {String(st.tail || '').replace(/\x1b\[[0-9;]*m/g, '')}</pre> : null}
    </div>
  )
}

/** The detector or reaction file, as text: saved in place (the runs made keep their own copies). */
function InputBox({ s, which, pickers }) {
  const [f, setF] = useState(null)
  const [text, setText] = useState('')
  const [say, setSay] = useState('')
  const [err, setErr] = useState('')
  const read = useCallback(() => loadInput(s.id, which).then((x) => { setF(x); setText(x.text); setErr('') }, (e) => setErr(e.message)), [s.id, which])
  useEffect(() => { setSay(''); read() }, [read])
  if (err) return <p className="rl-msg np-bad">{err}</p>
  if (!f) return <p className="rl-msg">{tr('np_loading')}</p>
  const dirty = text !== f.text
  const save = () => saveInput(s.id, which, f.version, text).then((r) => {
    setF(r.file); setText(r.file.text); setSay(tr(r.conflict ? 'np_input_conflict' : 'np_input_saved'))
  }, (e) => setSay(e.message))
  return (
    <div className="np-input">
      <div className="np-runline">
        {pickers}
        <span className="rl-mono np-path" title={f.path}>{f.name}</span>
        <button type="button" className="rl-btn" disabled={!dirty} {...press(save)}>{tr('np_input_save')}</button>
        <button type="button" className="rl-btn" disabled={!dirty} {...press(() => { setText(f.text); setSay('') })}>{tr('np_input_revert')}</button>
        <span className="rl-hint">{say || tr('np_input_hint')}</span>
      </div>
      <textarea className="np-text" spellCheck={false} value={text} onChange={(e) => { setText(e.target.value); setSay('') }}
        onKeyDown={(e) => { if ((e.metaKey || e.ctrlKey) && e.key === 's') { e.preventDefault(); if (dirty) save() } }} />
    </div>
  )
}

/** This label's runs, in one line (how many, how they ended, the last one), and the way to its run
 *  record (the project's ledger) where every run is, with its files and replay. */
export function Recent({ s }) {
  const [runs, setRuns] = useState(null)
  const look = useCallback(() => listRuns(s.project).then(setRuns, () => setRuns([])), [s.project])
  useEffect(() => { look(); window.addEventListener('np-run-ended', look); return () => window.removeEventListener('np-run-ended', look) }, [look])
  const mine = (runs || []).filter((r) => (s.modes || []).some((m) => m.label === r.label && m.kind === r.kind))
  const last = mine.reduce((a, r) => (String(r.time_utc) > String(a?.time_utc || '') ? r : a), null)
  const ok = mine.filter((r) => r.status === 'complete').length
  const bad = mine.filter((r) => r.status === 'failed').length
  const open = () => edCtx()?.openEdit({ id: `ledger:${s.project}`, kind: 'ledger', who: s.project, label: `${s.project.split('/').pop()}_runs.tsv` })
  return (
    <div className="np-runline">
      {!runs ? <span className="rl-hint">{tr('np_loading')}</span> : !mine.length ? <span className="rl-hint">{tr('np_none_runs')}</span> : (<>
        <span>{tr('np_recent_sum', mine.length, ok, bad)}</span>
        {last ? <span className="rl-hint">{tr('np_recent_last', last.run, (last.time_utc || '').slice(0, 16).replace('T', ' '))}
          {' '}<span className={`np-st ${last.status}`}>{tr(`np_st_${last.status}`)}</span></span> : null}
      </>)}
      <button type="button" className="rl-btn" disabled={!edCtx()} {...press(open)}>{tr('np_recent_open')}</button>
    </div>
  )
}

export function Inputs({ s }) {
  const [which, setWhich] = useState('detector')
  if (!s?.id) return null
  const pickers = ['detector', 'reaction'].map((w) => (
    <button key={w} type="button" className={`rl-btn${which === w ? ' on' : ''}`} {...press(() => setWhich(w))}>{w}</button>
  ))
  return <InputBox key={`${s.id}:${which}`} s={s} which={which} pickers={pickers} />
}
