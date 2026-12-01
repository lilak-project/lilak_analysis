/**
 * The run log tab: every project's ledger (<project>_runs.tsv), one row a run, the last first. As a
 * rack list: a click picks, a right click opens the run's kept inputs (data/run_configs/run_NNNN) in
 * an editor tab, with replay and its output in data viewer.
 */
import './strings.js'
import { useCallback, useEffect, useState } from 'react'
import { RackTable, RackRow, useColumnWidths, press } from 'racklist'
import { tr } from 'lilak-ui/i18n.jsx'
import { listRuns, runConfig, startRun, viewerHref } from './api.js'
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
              output: r.exists ? <span title={r.output_path}>{size(r.size)}</span> : '' }} />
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
  const r = lastRuns.find((x) => keyOf(x) === who)
  // The script that runs this label (the replay goes through it, as by hand).
  const modeOf = (s) => (s.modes || []).find((m) => m.label === r.label && m.kind === kind && m.runnable)
  const script = r && (api.doc?.scripts || []).find((s) => s.project === project && s.replay && modeOf(s))
  const replay = () => startRun({ id: script.id, mode: modeOf(script).mode, replay: Number(run) }).then(() => { setSay(''); api.openItem(script.id) }, (e) => setSay(e.message))
  const f = cfg?.files?.[at]
  return (
    <div className="np-view">
      <div className="np-runline">
        <span className="np-meta rl-hint">{tr('np_cfg_meta', project, run, r)}</span>
        {r ? <button type="button" className="rl-btn" disabled={!script} title={script ? tr('np_replay_hint') : tr('np_no_script')} {...press(replay)}>{tr('np_replay')}</button> : null}
        {r?.exists ? <a className="rl-btn" href={viewerHref(r.output_path)} target="_blank" rel="noreferrer" title={tr('np_viewer_hint')}>{tr('np_open_viewer')}</a> : null}
      </div>
      {say ? <p className="rl-msg np-bad">{say}</p> : null}
      {err ? <p className="rl-msg np-bad">{err}</p> : !cfg ? <p className="rl-msg">{tr('np_loading')}</p> : (
        <>
          <div className="np-h">{tr('np_cfg_files')}
            {cfg.files.map((x, i) => <button key={x.name} type="button" className={`rl-btn${i === at ? ' on' : ''}`} {...press(() => setAt(i))}>{x.name.split('/').pop()}</button>)}
          </div>
          {f ? <pre className="np-text np-ro" title={`${cfg.path}/${f.name}`}>{f.text ?? `(${size(f.size)})`}</pre> : null}
        </>
      )}
    </div>
  )
}
