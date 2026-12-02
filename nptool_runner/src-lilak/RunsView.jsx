/**
 * The run log tab: every project's ledger (<project>_runs.tsv), one row a run, the last first. As a
 * rack list: a click picks, a right click opens the run's kept inputs (data/run_configs/run_NNNN) in
 * an editor tab, with replay and its output in data viewer.
 */
import './strings.js'
import { useCallback, useEffect, useState } from 'react'
import { RackTable, RackRow, RackField, RackActions, useColumnWidths, press } from 'racklist'
import { tr } from 'lilak-ui/i18n.jsx'
import { listRuns, runConfig, startRun } from './api.js'
import { ViewerOff, InFiles, OutFile } from './ScriptView.jsx'

const TONE = 'var(--rk-brand, #c2410c)'          // the field titles in the service's colour, as every editor here
import { hitIn, startPick } from './pick.js'

const COLS = [
  { k: 'chk', label: '', w: 26, fix: true },
  { k: 'run', label: 'np_c_run', w: 50, num: true },
  { k: 'when', label: 'np_c_when', w: 130 },
  { k: 'project', label: 'np_c_project', w: 150, min: 80 },
  { k: 'label', label: 'np_c_label', w: 220, min: 100 },
  { k: 'kind', label: 'np_c_kind', w: 50 },
  { k: 'events', label: 'np_c_events', w: 80, num: true },
  { k: 'seed', label: 'np_c_seed', w: 100, num: true },
  { k: 'status', label: 'np_c_status', w: 90 },
  { k: 'input', label: 'np_c_input', w: 260, min: 80 },
  { k: 'output', label: 'np_c_output', w: 90 },
]
export let lastRuns = []
export const keyOf = (r) => `${r.project}#${r.run}#${r.kind}`
export const openConfig = (api, r) => api.openEdit({ id: `cfg:${keyOf(r)}`, kind: 'config', who: keyOf(r), label: tr('np_cfg_title', r.project.split('/').pop(), r.run) })
const size = (n) => (n == null ? '' : n > 1e9 ? `${(n / 1e9).toFixed(1)} GB` : n > 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.ceil(n / 1e3)} kB`)

export default function RunsView({ api }) {
  const [runs, setRuns] = useState(null)
  const [err, setErr] = useState('')
  useEffect(() => { startPick(api); return () => startPick(api) }, [])   // eslint-disable-line react-hooks/exhaustive-deps
  const look = useCallback(() => listRuns().then((l) => { lastRuns = l; setRuns(l); setErr('') }, (e) => setErr(e.message)), [])
  useEffect(() => { look() }, [look])
  const going = (runs || []).some((r) => r.status === 'reserved')
  useEffect(() => {
    if (!going) return undefined
    const t = setInterval(look, 5000)
    return () => clearInterval(t)
  }, [going, look])
  const { drag, sized } = useColumnWidths('nptool_runner.runs.cols', COLS)
  const cols = sized(COLS.map((c) => ({ ...c, label: c.label && tr(c.label) })), Infinity)
  const q = String(api.query || '').trim().toLowerCase()
  const shown = (runs || []).filter((r) => !q || `${r.run} ${r.project} ${r.label} ${r.kind} ${r.status} ${r.seed}`.toLowerCase().includes(q))
  const ids = shown.map(keyOf)
  return (
    <div className="np-runs">
      <div className="np-bar">
        <span className="np-tag">{tr('np_runs_count', shown.length)}</span>
        <button type="button" className="rl-btn" {...press(look)}>{tr('np_runs_again')}</button>
      </div>
      <RackTable cols={cols} onDrag={drag('')}>
        {shown.map((r, i) => (
          <RackRow key={keyOf(r)} cols={cols} className={`rl-hit${api.picked?.has(keyOf(r)) ? ' on' : ''}`}
            onClick={(e) => hitIn(api, ids, i, e.shiftKey)}
            onContextMenu={(e) => { e.preventDefault(); openConfig(api, r) }}
            cell={{ chk: <input type="checkbox" checked={!!api.picked?.has(keyOf(r))} readOnly tabIndex={-1} />,
              run: r.run, when: (r.time_utc || '').slice(0, 16).replace('T', ' '), project: r.project,
              label: <span title={tr('np_runs_hint')}>{r.label}</span>, kind: r.kind, events: r.events, seed: r.seed,
              status: <span className={`np-st ${r.status}`}>{tr(`np_st_${r.status}`)}</span>,
              output: r.exists ? <span title={r.output_path}>{size(r.size)}</span> : '', input: <InFiles r={r} /> }} />
        ))}
      </RackTable>
      {err ? <div className="np-say np-bad">{err}</div> : runs && !shown.length ? <div className="np-say">{tr('np_none_runs')}</div> : null}
    </div>
  )
}

/** A run's kept inputs, read only: what it ran with, and the way to run it again. */
export function ConfigView({ who, api }) {
  const [project, run, kind] = String(who || '').split('#')
  const [cfg, setCfg] = useState(null)
  const [err, setErr] = useState('')
  const [say, setSay] = useState('')
  const [at, setAt] = useState(0)
  useEffect(() => { runConfig(project, run).then(setCfg, (e) => setErr(e.message)) }, [project, run])
  // The run's ledger line: from the list already read, else read here (a tab kept over a reload).
  const [found, setFound] = useState(null)
  const r = lastRuns.find((x) => keyOf(x) === who) || found
  useEffect(() => {
    if (!lastRuns.some((x) => keyOf(x) === who)) listRuns(project).then((l) => setFound(l.find((x) => keyOf(x) === who) || null), () => {})
  }, [who, project])
  // The script that runs this label (the replay goes through it, as by hand).
  const modeOf = (s) => (s.modes || []).find((m) => m.label === r.label && m.kind === kind && m.runnable)
  const script = r && (api.doc?.scripts || []).find((s) => s.project === project && s.replay && modeOf(s))
  const replay = () => startRun({ id: script.id, mode: modeOf(script).mode, replay: Number(run) }).then(() => { setSay(''); api.openItem(script.id) }, (e) => setSay(e.message))
  const f = cfg?.files?.[at]
  // A rack record: the bar (replay, data viewer, tool, close), then labelled rows.
  return (
    <div className="rl-edit">
      <RackActions onClose={() => api.closeEdit(`cfg:${who}`)} extra={<>
        {r ? <button type="button" className="rl-btn" disabled={!script} title={script ? tr('np_replay_hint') : tr('np_no_script')} {...press(replay)}>{tr('np_replay')}</button> : null}
        {r?.exists ? <ViewerOff /> : null}
      </>} />
      <div className="rl-rec">
        <RackField label={tr('np_c_run')} tone={TONE}><span>{tr('np_cfg_meta', project, run, r)}</span></RackField>
        {r ? <RackField label={tr('np_in')} tone={TONE}><span className="rl-mono">{[r.detector, r.reaction].filter(Boolean).join('  ·  ')}</span></RackField> : null}
        {r ? <RackField label={tr('np_out')} tone={TONE}><OutFile r={r} /></RackField> : null}
        {say ? <RackField label="" tone={TONE}><span className="np-bad">{say}</span></RackField> : null}
        <RackField label={tr('np_cfg_files')} tone={TONE}>
          {err ? <span className="np-bad">{err}</span> : !cfg ? <span className="rl-hint">{tr('np_loading')}</span> : <>
            <span className="rl-mono rl-hint">{cfg.path}</span>
            <span className="np-picks">
              {cfg.files.map((x, i) => <button key={x.name} type="button" className={`rl-btn${i === at ? ' on' : ''}`} title={`${x.name} · ${size(x.size)}`}
                {...press(() => setAt(i))}>{x.name.split('/').pop()}</button>)}
            </span>
          </>}
        </RackField>
        {f ? (
          <RackField label={tr('np_cfg_text')} tone={TONE}>
            <textarea className="rl-in np-text" readOnly spellCheck={false} value={f.text ?? `(${size(f.size)})`} title={`${cfg.path}/${f.name}`} />
          </RackField>
        ) : null}
      </div>
    </div>
  )
}
