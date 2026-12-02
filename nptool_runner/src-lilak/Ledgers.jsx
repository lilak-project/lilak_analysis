/**
 * Run records (기록장): every project folder's <folder>_runs.tsv, one line each, in home's third
 * mode, starred ones first; a click opens the record in an editor pane drawn as a rack record
 * (RackActions bar, labelled rows): the file, its labels (how each runs and from which scripts)
 * and its history (every run, the last first).
 */
import './strings.js'
import { Fragment, useEffect, useMemo, useState } from 'react'
import { RackTable, RackRow, RackStar, RackField, RackActions, useColumnWidths, press } from 'racklist'
import { tr } from 'lilak-ui/i18n.jsx'
import Icon from 'lilak-ui/icons.jsx'
import { listRuns, runConfig } from './api.js'
import { ViewerOff, SendLilak, fmtSize } from './ScriptView.jsx'
import { openConfig, lastRuns } from './RunsView.jsx'

const TONE = 'var(--rk-brand, #c2410c)'          // the field titles in the service's colour, as the script editor's
const tsvOf = (p) => `${p}/${p.split('/').pop()}_runs.tsv`
const when = (r) => (r?.time_utc || '').slice(0, 16).replace('T', ' ')
const edId = (project) => `ledger:${project}`
export const openLedger = (api, project) =>
  api.openEdit({ id: edId(project), kind: 'ledger', who: project, label: tsvOf(project).split('/').pop() })

/** The starred records (settings.record_favs, saved with the scripts' tags and notes). */
export const recFavs = (api) => new Set(api.doc?.settings?.record_favs || [])
export function starRecord(api, project, on) {
  const s = recFavs(api)
  if (on) s.add(project); else s.delete(project)
  return api.commit({ settings: { ...(api.doc?.settings || {}), record_favs: [...s].sort() } },
    tr(on ? 'rk_fav_on' : 'rk_fav_off', tsvOf(project).split('/').pop()))
}

/** The runs, by project: { project, runs (as listed), labels, ok, bad, last }. */
function byProject(runs) {
  const m = new Map()
  for (const r of runs) {
    if (!m.has(r.project)) m.set(r.project, [])
    m.get(r.project).push(r)
  }
  return [...m].map(([project, rs]) => ({
    project, runs: rs, labels: new Set(rs.map((r) => r.label)).size,
    ok: rs.filter((r) => r.status === 'complete').length, bad: rs.filter((r) => r.status === 'failed').length,
    last: rs.reduce((a, r) => (String(r.time_utc) > String(a?.time_utc || '') ? r : a), null),
  }))
}

const COLS = [
  { k: 'fav', label: '', w: 28, fix: true },
  { k: 'num', label: '#', w: 40, fix: true },
  { k: 'name', label: 'np_lg_file', w: 380, min: 160 },
  { k: 'labels', label: 'np_lg_labels', w: 70, num: true },
  { k: 'runs', label: 'np_lg_runs', w: 70, num: true },
  { k: 'state', label: 'np_c_status', w: 130 },
  { k: 'last', label: 'np_lg_last', w: 130 },
]

/** Home's run-records mode: one line a record, the starred first, then the last run first. */
export function LedgerList({ api, favOnly }) {
  const [runs, setRuns] = useState(null)
  const [err, setErr] = useState('')
  useEffect(() => { listRuns().then(setRuns, (e) => setErr(e.message)) }, [])
  const favs = recFavs(api)
  const q = String(api.query || '').trim().toLowerCase()
  const shown = useMemo(() => byProject(runs || [])
    .filter((l) => (!q || l.project.toLowerCase().includes(q) || l.runs.some((r) => String(r.label).toLowerCase().includes(q)))
      && (!favOnly || favs.has(l.project)))
    .sort((a, b) => (favs.has(b.project) - favs.has(a.project)) || String(b.last?.time_utc).localeCompare(String(a.last?.time_utc))),
  [runs, q, favOnly, api.doc?.settings])   // eslint-disable-line react-hooks/exhaustive-deps
  const { drag, sized } = useColumnWidths('nptool_runner.ledgers.cols', COLS)
  const cols = sized(COLS.map((c) => ({ ...c, label: c.label && tr(c.label) })), Infinity)
  return (
    <>
      <RackTable cols={cols} onDrag={drag('')}>
        {shown.map((l, i) => (
          <RackRow key={l.project} cols={cols} className="av-frow rl-hit" onClick={() => openLedger(api, l.project)}
            onContextMenu={(e) => { e.preventDefault(); openLedger(api, l.project) }}
            cell={{ fav: <RackStar on={favs.has(l.project)} onToggle={() => starRecord(api, l.project, !favs.has(l.project))} />,
              num: i + 1,
              name: <span className="av-dname" title={tsvOf(l.project)}><Icon name="file" size={15} /> {tsvOf(l.project).split('/').pop()}
                <span className="av-file-path">{l.project}/</span></span>,
              labels: l.labels, runs: l.runs.length,
              state: <span className="np-st">{tr('np_lg_state', l.ok, l.bad)}</span>, last: when(l.last) }} />
        ))}
      </RackTable>
      {err ? <div className="av-say np-bad">{err}</div> : !runs ? <div className="av-say">{tr('np_loading')}</div>
        : !shown.length ? <div className="av-say">{tr('np_lg_none')}</div> : null}
    </>
  )
}

const LCOLS = [
  { k: 'label', label: 'np_c_label', w: 240, min: 100 },
  { k: 'kind', label: 'np_c_kind', w: 50 },
  { k: 'n', label: 'np_lg_runs', w: 50, num: true },
  { k: 'last', label: 'np_lg_last', w: 130 },
  { k: 'detector', label: 'np_lg_detector', w: 220, min: 80 },
  { k: 'reaction', label: 'np_lg_reaction', w: 220, min: 80 },
  { k: 'events', label: 'np_c_events', w: 70, num: true },
  { k: 'scripts', label: 'np_lg_scripts', w: 260, min: 100 },
]
const HCOLS = [
  { k: 'run', label: 'np_c_run', w: 50, num: true },
  { k: 'when', label: 'np_c_when', w: 130 },
  { k: 'label', label: 'np_c_label', w: 240, min: 100 },
  { k: 'kind', label: 'np_c_kind', w: 50 },
  { k: 'events', label: 'np_c_events', w: 70, num: true },
  { k: 'seed', label: 'np_c_seed', w: 100, num: true },
  { k: 'status', label: 'np_c_status', w: 90 },
]

/** Under a run of the history: its files — what went in (as the ledger names them, and the copies
 *  kept for it in data/run_configs/run_NNNN), what came out — and the command it ran. */
function RunFiles({ r, api }) {
  const [cfg, setCfg] = useState(null)
  useEffect(() => { if (r.config) runConfig(r.project, r.run).then(setCfg, () => setCfg({ files: [] })) }, [r.project, r.run, r.config])
  // One section a thing: its name on the left, what it holds on the right, its button at the right end.
  const sec = (label, body, act) => (
    <div className="np-sec">
      <span className="np-sec-k">{label}</span>
      <div className="np-sec-v">{body}</div>
      <div className="np-sec-a">{act}</div>
    </div>
  )
  return (
    <div className="np-more">
      {sec(tr('np_in'), (
        <div className="np-flist">
          {[r.detector, r.reaction].filter(Boolean).map((p) => <div key={p} className="np-frow"><span className="rl-mono">{p}</span></div>)}
        </div>
      ))}
      {sec(tr('np_cfg_files'), !r.config ? <span className="rl-hint">{tr('np_cfg_none')}</span> : !cfg ? <span className="rl-hint">{tr('np_loading')}</span> : (<>
        <div className="rl-mono rl-hint np-sec-path">{cfg.path}</div>
        <div className="np-flist">
          {cfg.files.map((f) => <div key={f.name} className="np-frow"><span className="rl-mono">{f.name}</span><span className="rl-hint">{fmtSize(f.size)}</span></div>)}
        </div>
      </>), r.config ? <button type="button" className="rl-btn" title={tr('np_cfg_open_hint')} {...press(() => openConfig(api, r))}>{tr('np_cfg_open')}</button> : null)}
      {sec(tr('np_out'), r.output ? (
        <div className="np-flist">
          <div className={`np-frow${r.exists ? '' : ' np-gone'}`}><span className="rl-mono">{r.output_path || r.output}</span>
            <span className="rl-hint">{r.exists ? fmtSize(r.size) : tr('np_out_gone')}</span></div>
        </div>
      ) : <span className="rl-hint">{tr('np_out_none')}</span>, r.exists ? <><ViewerOff /><SendLilak r={r} /></> : null)}
      {r.command ? sec(tr('np_cmd'), <pre className="rl-mono np-code">{r.command}</pre>) : null}
    </div>
  )
}

/** One run record, as a rack record: the bar (reload, star, close), then labelled rows. */
export function LedgerView({ who, api }) {
  const project = String(who || '')
  const [runs, setRuns] = useState(null)
  const [err, setErr] = useState('')
  const look = () => listRuns(project).then((l) => {
    setRuns(l)
    for (const r of l) if (!lastRuns.some((x) => x.project === r.project && x.run === r.run && x.kind === r.kind)) lastRuns.push(r)   // kept inputs read them
  }, (e) => setErr(e.message))
  useEffect(() => { look() }, [project])   // eslint-disable-line react-hooks/exhaustive-deps
  const scripts = (api.doc?.scripts || []).filter((s) => s.project === project)
  // One line a label and kind: its last run says how it runs (detector, reaction, events).
  const labels = useMemo(() => {
    const m = new Map()
    for (const r of runs || []) {
      const k = `${r.label}\t${r.kind}`
      const o = m.get(k) || { label: r.label, kind: r.kind, n: 0, last: null }
      o.n += 1
      if (!o.last || String(r.time_utc) > String(o.last.time_utc)) o.last = r
      m.set(k, o)
    }
    return [...m.values()].sort((a, b) => String(b.last.time_utc).localeCompare(String(a.last.time_utc)))
  }, [runs])
  const usedBy = (l) => scripts.flatMap((s) => (s.modes || []).filter((m) => m.label === l.label && m.kind === l.kind).map((m) => ({ s, m })))
  const fav = recFavs(api).has(project)
  const [more, setMore] = useState('')     // the run whose files are open below it
  const L = useColumnWidths('nptool_runner.ledger.labels', LCOLS)
  const H = useColumnWidths('nptool_runner.ledger.runs', HCOLS)
  const lcols = L.sized(LCOLS.map((c) => ({ ...c, label: c.label && tr(c.label) })), Infinity)
  const hcols = H.sized(HCOLS.map((c) => ({ ...c, label: c.label && tr(c.label) })), Infinity)
  const ok = (runs || []).filter((r) => r.status === 'complete').length
  const bad = (runs || []).filter((r) => r.status === 'failed').length
  return (
    <div className="rl-edit">
      <RackActions onClose={() => api.closeEdit(edId(project))}
        extra={<button type="button" className="rl-btn" {...press(look)}>{tr('np_runs_again')}</button>}
        box={(
          <div className="rl-box-line">
            <RackStar on={fav} onToggle={() => starRecord(api, project, !fav)} />
            <span className="rl-hint">{tr(fav ? 'rk_fav_remove' : 'rk_fav_add')}</span>
          </div>
        )} />
      <div className="rl-rec">
        <RackField label={tr('np_lg_file')} tone={TONE}>
          {/* The star is the toolbox's, as every rack record's (and the list's). */}
          <span className="rl-mono np-recline">{fav ? '★ ' : ''}{tsvOf(project)}</span>
        </RackField>
        <RackField label={tr('np_lg_runs')} tone={TONE}>
          {runs ? <span>{tr('np_lg_head', runs.length, labels.length)} · <span className="np-st">{tr('np_lg_state', ok, bad)}</span></span>
            : err ? <span className="np-bad">{err}</span> : <span className="rl-hint">{tr('np_loading')}</span>}
        </RackField>
        <RackField label={tr('np_lg_labels_h')} tone={TONE}>
          <div className="np-fieldtbl">
            <RackTable cols={lcols} onDrag={L.drag('')}>
              {labels.map((l) => (
                <RackRow key={`${l.label}\t${l.kind}`} cols={lcols} cell={{
                  label: <span className="rl-mono">{l.label}</span>, kind: l.kind, n: l.n, last: when(l.last),
                  detector: <span className="rl-mono" title={l.last.detector}>{l.last.detector}</span>,
                  reaction: <span className="rl-mono" title={l.last.reaction}>{l.last.reaction}</span>, events: l.last.events,
                  scripts: usedBy(l).length ? usedBy(l).map(({ s, m }) => (
                    <button key={`${s.id}:${m.mode}`} type="button" className="rl-btn" title={s.id} {...press(() => api.openItem(s.id))}>{`${s.name} · ${m.mode}`}</button>
                  )) : <span className="rl-hint">{tr('np_lg_no_script')}</span> }} />
              ))}
            </RackTable>
          </div>
        </RackField>
        <RackField label={tr('np_lg_history')} tone={TONE}>
          <div className="np-fieldtbl">
            <RackTable cols={hcols} onDrag={H.drag('')}>
              {(runs || []).map((r) => {
                const k = `${r.run}${r.kind}`
                const on = more === k
                return (
                  <Fragment key={k}>
                    {/* A click opens the run's files below it; another click shuts them. */}
                    <RackRow cols={hcols} className={`rl-hit${on ? ' on' : ''}`} onClick={() => setMore(on ? '' : k)}
                      cell={{ run: r.run, when: when(r), label: <span className="rl-mono">{r.label}</span>, kind: r.kind, events: r.events, seed: r.seed,
                        status: <span className={`np-st ${r.status}`}>{tr(`np_st_${r.status}`)}</span> }} />
                    {on ? <RunFiles r={r} api={api} /> : null}
                  </Fragment>
                )
              })}
            </RackTable>
          </div>
        </RackField>
      </div>
    </div>
  )
}
