import { useEffect, useRef, useState } from 'react'
import { load, save } from 'racklist'
import { tr } from 'lilak-ui/i18n.jsx'
import { execStart, execState, execStop, k8sInfo, registerPars, loadFile } from './api.js'
import { setStale, useStale, setRunState, useEnv } from './toolstate.js'

const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const KEY = (id) => `lilak_flow.run.${id}`
// What the last good Init of a file ran on (the file's version and its settings; not the Init values, which an
// Init itself changes): Run waits until it is what the file is now.
const OK = (id) => `lilak_flow.initok.${id}`
const ON = 'lilak_flow.on'   // where runs go, for every file: { where: 'here' | 'k8s', cpu, memory }
const TAIL = 20000   // what the browser keeps of root's output, for the drawer when you come back

/** Init or run this file here. A Run keeps the values it started from as a parameters set. The last
 *  run of each file is kept in the browser (the drawer's output, the parameters button); come back while
 *  it still runs and the page follows it again. Runs of a run number are runboard's, not this page's. */
// What LILAK names the run's output (atomx_0421.conv.root): Name_RunID.Tag, the log's name too.
const stem = (out, par) => {
  const base = String(out || '').split('/').pop().replace(/\.root$/, '')
  if (base) return base
  const n = par('LKRun/Name'), r = par('LKRun/RunID'), t = par('LKRun/Tag')
  return [n, r && `_${String(r).padStart(4, '0')}`, t && `.${t}`].filter(Boolean).join('') || ''
}

/** `pars`: the board's dry Init values ([[group/name, value]]); `out`: the output file it named. */
export default function RunLog({ id, path, block = '', exists = false, onAsk, pars = [], out, onState, openRec, openInit, onNote }) {
  const [now, setNow] = useState(null)      // { mode, seconds } while it runs
  const [said, setSaid] = useState(null)    // { ok, log, error }
  const [sure, setSure] = useState(false)   // Run pressed once over an output already there
  const [rid, setRid] = useState(null)      // the run going, for Stop
  const [k8s, setK8s] = useState(false)     // this server may send a run to Kubernetes
  const [on, setOn] = useState(() => ({ where: 'here', cpu: '1', memory: '4Gi', ...load(ON, {}) }))
  const live = useRef(true)
  useEffect(() => () => { live.current = false }, [])
  useEffect(() => { k8sInfo().then((r) => live.current && setK8s(!!r.ok)) }, [])
  const setOnSaved = (x) => setOn((o) => { const n = { ...o, ...x }; save(ON, n); return n })
  const par = (k) => pars.find(([x]) => x === k)?.[1] || ''
  const name = stem(out, par) || path.split('/').pop()
  const changed = useStale(id)   // changed since the last good Init: Init first, Run waits
  // Run waits too for a good Init on what the file and its settings are now (a file just made, or
  // changed in another page, has had none).
  const env = useEnv(id)
  const [ver, setVer] = useState(null)
  useEffect(() => { let on = true; loadFile(id).then((f) => on && setVer(f.version), () => {}); return () => { on = false } }, [id, changed])
  const envNow = useRef(env)
  envNow.current = env
  const noInit = ver == null || load(OK(id), null) !== JSON.stringify([ver, env])
  const stale = changed || noInit
  // A refusal or failure goes to the service's bottom bar (where its other messages are), not into this row.
  useEffect(() => { if (said?.error) onNote?.(said.error) }, [said?.error])   // eslint-disable-line react-hooks/exhaustive-deps
  const keep = (r) => save(KEY(id), { ...r, st: r.st && { ...r.st, tail: String(r.st.tail || '').slice(-TAIL) } })

  // Watch run `rid` to its end. `pset`: the parameters set a Run started from.
  const follow = async (mode, rid, pset, backup = '') => {
    let st
    for (;;) {
      try { st = await execState(rid) } catch (e) {
        if (live.current) { setNow(null); setSaid({ pset, error: e.message }) }
        return
      }
      if (live.current) { setNow(st.done ? null : { mode, seconds: st.seconds }); setRid(st.done ? null : rid) }
      onState?.({ mode, rid, st })
      keep({ mode, rid, pset, st, backup })
      if (st.done) break
      await wait(2000)
      if (!live.current) return   // left: the next visit picks it up
    }
    if (st.ok) {
      setStale(id, false)
      const f = await loadFile(id).catch(() => null)
      if (f) { save(OK(id), JSON.stringify([f.version, envNow.current])); if (live.current) setVer(f.version) }
    }
    window.dispatchEvent(new CustomEvent('lilak_flow:ran', { detail: { id } }))   // the output card reads its RunHeader again
    keep({ mode, rid, pset, st, written: true })
    if (live.current) setSaid((s) => ({ ...s, ok: st.ok, pset }))
  }

  // Back on this file: its last run as it was left, and still followed if it was going.
  useEffect(() => {
    const r = load(KEY(id), null)
    setSaid(r ? { ok: r.st?.ok, pset: r.pset } : null)
    setNow(null)
    if (!r) { onState?.(null); return }
    onState?.({ mode: r.mode, rid: r.rid, st: r.st })
    if (!r.written) follow(r.mode, r.rid, r.pset, r.backup)
  }, [id])   // eslint-disable-line react-hooks/exhaustive-deps

  const go = async (mode) => {
    if (mode === 'init') openInit?.()   // the values after Init, beside the run's output
    setSaid(null)
    let rid, backup = ''
    try {
      ({ rid, backup = '' } = await execStart(id, mode, envNow.current, k8s && on.where === 'k8s' ? on : { where: 'here' }))
    } catch (e) { setSaid({ error: /Method Not Allowed|^40[45]$/.test(e.message) ? tr('av_old_server') : e.message }); return }
    setNow({ mode, seconds: 0 })
    setRid(rid)
    onState?.({ mode, rid, st: null })
    const d = new Date(), pad = (n) => String(n).padStart(2, '0')
    const date = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, time = `${pad(d.getHours())}:${pad(d.getMinutes())}`
    // The values a Run starts from (the board's Init of the file as saved), kept in parameters.
    let params = []
    try {
      // Only a Run's values are a parameter set (an Init only checks the file).
      const set = mode === 'run' && pars.length && await registerPars(pars.map(([k, v]) => `${k} ${v}`).join('\n') + '\n', `${name} ${date} ${time} Run`)
      if (set) params = [set]
    } catch (e) { setSaid({ error: tr('av_run_nopars', e.message) }) }
    const pset = params[0] || null
    keep({ mode, rid, pset, st: null, backup })
    await follow(mode, rid, pset, backup)
  }

  const goRef = useRef(null)
  goRef.current = go
  useEffect(() => {
    const on = (e) => { if (e.detail?.id === id && !now) goRef.current?.(e.detail.mode) }
    window.addEventListener('lilak_flow:exec', on)
    return () => window.removeEventListener('lilak_flow:exec', on)
  }, [id, now])
  // The Run button as it stands (off and why, asking before it writes over), for a copy of it elsewhere
  // (the Init values tab): that copy presses this one (lilak_flow:press), so it does just what this does.
  const runOff = !!now || stale || !!block
  const runTitle = block ? tr(block) : stale ? tr(changed ? 'av_run_stale' : 'av_run_noinit') : tr('av_run_run_hint')
  const runLabel = now?.mode === 'run' ? `Run · ${now.seconds} s` : sure ? tr('av_over_sure') : 'Run'
  const pressRun = () => (exists && !sure ? (setSure(true), onAsk?.()) : (setSure(false), go('run')))
  const pressRef = useRef(pressRun)
  pressRef.current = runOff ? null : pressRun
  useEffect(() => { setRunState(id, { off: runOff, title: runTitle, label: runLabel, sure }) }, [id, runOff, runTitle, runLabel, sure])
  useEffect(() => {
    const on = (e) => { if (e.detail?.id === id) pressRef.current?.() }
    window.addEventListener('lilak_flow:press', on)
    return () => window.removeEventListener('lilak_flow:press', on)
  }, [id])
  return (
    <>
      {['init', 'run'].map((m) => (
        <button key={m} type="button" className={`rl-btn${(m === 'run') !== stale ? ' av-go' : ''}`} disabled={!!now || (m === 'run' && (stale || !!block))}
          title={m === 'run' && block ? tr(block) : m === 'run' && stale ? tr(changed ? 'av_run_stale' : 'av_run_noinit') : tr(`av_run_${m}_hint`)}
          onBlur={() => setSure(false)}
          onClick={() => (m === 'run' && exists && !sure ? (setSure(true), onAsk?.()) : (setSure(false), go(m)))}>
          {now?.mode === m ? `${m === 'init' ? 'Init' : 'Run'} · ${now.seconds} s` : m === 'run' && sure ? tr('av_over_sure') : m === 'init' ? 'Init' : 'Run'}</button>
      ))}
      {now && rid && (
        <button type="button" className="rl-btn" title={tr('av_stop_hint')}
          onClick={() => execStop(rid).catch((e) => setSaid({ error: e.message }))}>{tr('av_stop')}</button>
      )}
      {k8s && (
        <>
          <button type="button" className="rl-btn" disabled={!!now} title={tr('av_where_hint')}
            onClick={() => setOnSaved({ where: on.where === 'k8s' ? 'here' : 'k8s' })}>{on.where === 'k8s' ? tr('av_where_k8s') : tr('av_where_here')}</button>
          {on.where === 'k8s' && (
            <>
              <input className="rl-in" style={{ width: 52 }} disabled={!!now} value={on.cpu} title={tr('av_cpu')} aria-label={tr('av_cpu')}
                onChange={(e) => setOnSaved({ cpu: e.target.value.trim() })} />
              <input className="rl-in" style={{ width: 64 }} disabled={!!now} value={on.memory} title={tr('av_memory')} aria-label={tr('av_memory')}
                onChange={(e) => setOnSaved({ memory: e.target.value.trim() })} />
            </>
          )}
        </>
      )}
      <button type="button" className="rl-btn" disabled={!said?.pset} title={said?.pset ? tr('av_pars_open') : tr('av_pars_none')}
        onClick={() => openRec?.(said.pset, `parameters · ${name}`)}>parameters</button>
    </>
  )
}
