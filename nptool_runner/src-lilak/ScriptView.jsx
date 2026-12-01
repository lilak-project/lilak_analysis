/**
 * A run script's editor: in its top bar mode, events, seed and Run; the Run field follows the run, its input files
 * (detector and reaction, saved in place) and its label's runs from the project's ledger (replay,
 * output in data viewer). Each is its own field of the editor; a replay is followed by the Run field.
 */
import './strings.js'
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { tr } from 'lilak-ui/i18n.jsx'
import { press } from 'racklist'
import { loadInput, saveInput, startRun, runState, stopRun, listExecs, listRuns, viewerHref } from './api.js'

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
  const m = mode || (modes.find((x) => x.runnable) || modes[0])?.mode
  return modes.find((x) => x.mode === m) || { mode: m }
}

export function Status({ st }) {
  if (!st) return null
  if (!st.done) return <span className="np-st run">{tr('np_running', st.run, st.events, st.progress, st.remain)}</span>
  if (st.stopped) return <span className="np-st bad">{tr('np_stopped')}</span>
  return st.ok ? <span className="np-st ok">{tr('np_done_ok', st.run, st.seconds)}</span>
    : <span className="np-st bad">{tr('np_done_bad', st.returncode)}</span>
}

/** One of a few, from a menu drawn in the page (as note's mode): no `<select>`, whose closing ate the next click. */
function MenuPick({ value, items, onPick, label, off }) {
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
        title={label} {...press(() => setOpen(!open))}>{value} ▾</button>
      {open ? (
        <span className="np-pick-menu" role="listbox" aria-label={label}>
          {items.map(([k, hint]) => (
            <button key={k} type="button" role="option" aria-selected={k === value} title={hint}
              className={`rl-btn${k === value ? ' on' : ''}`} {...press(() => { setOpen(false); if (k !== value) onPick(k) })}>{k}</button>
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
          {st.ok && st.output ? <a className="rl-btn" href={viewerHref(`${dir}/${st.output}`)} target="_blank" rel="noreferrer"
            title={tr('np_viewer_hint')}>{tr('np_open_viewer')}</a> : null}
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

/** This label's runs, from the project's ledger. */
export function Recent({ s }) {
  const [runs, setRuns] = useState(null)
  const [say, setSay] = useState('')
  const look = useCallback(() => listRuns(s.project).then(setRuns, () => setRuns([])), [s.project])
  useEffect(() => { look(); window.addEventListener('np-run-ended', look); return () => window.removeEventListener('np-run-ended', look) }, [look])
  const onReplay = (n, mode) => startRun({ id: s.id, mode, replay: n }).then((r) => { setSay(''); put(s.id, { mode }); follow(s.id, r.rid) }, (e) => setSay(e.message))
  const modeOf = (r) => (s.modes || []).find((m) => m.label === r.label && m.kind === r.kind)
  const mine = (runs || []).filter(modeOf)
  return (
    <div className="np-recent">
      {say ? <p className="rl-msg np-bad">{say}</p> : null}
      {!runs ? <p className="rl-msg">{tr('np_loading')}</p> : !mine.length ? <p className="rl-msg">{tr('np_none_runs')}</p> : (
        <table className="np-tbl"><tbody>
          {mine.slice(0, 30).map((r) => (
            <tr key={`${r.run}${r.kind}`}>
              <td className="rl-mono">{r.run}</td><td>{r.time_utc?.slice(0, 16).replace('T', ' ')}</td>
              <td className="rl-hint">{modeOf(r)?.mode}</td><td className="num">{r.events}</td><td className={`np-st ${r.status}`}>{tr(`np_st_${r.status}`)}</td>
              <td>{s.replay && r.config && modeOf(r)?.runnable ? <button type="button" className="rl-btn" title={tr('np_replay_hint')} {...press(() => onReplay(r.run, modeOf(r).mode))}>{tr('np_replay')}</button> : null}</td>
              <td>{r.exists ? <a className="rl-btn" href={viewerHref(r.output_path)} target="_blank" rel="noreferrer" title={tr('np_viewer_hint')}>{tr('np_open_viewer')}</a> : null}</td>
            </tr>
          ))}
        </tbody></table>
      )}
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
