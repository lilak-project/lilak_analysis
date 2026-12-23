/**
 * Adding a task (or a detector) to a run, in an editor pane beside the board: every class `lilak/add`
 * takes, searched, with what LILAK's metadata says of it (its brief, the branches it reads and makes).
 * Opened from the Run card's + (all of them) or from a branch card (those that read or make that
 * branch first). An add goes the way a card's does: through the board (lilak_flow:apply), else
 * straight into the file.
 */
import './strings.js'
import { useEffect, useMemo, useState } from 'react'
import { tr } from 'lilak-ui/i18n.jsx'
import { RackActions, RackField, RackTable, RackRow, useColumnWidths } from 'racklist'
import { loadTasks, loadFile, saveFile } from './api.js'
import { addTask } from './rows.js'
import { setStale } from './toolstate.js'
import { txt } from './Guide.jsx'

const COLS = [
  { k: 'cls', label: 'av_tp_class', w: 230, min: 120 },
  { k: 'kind', label: 'av_tp_kind', w: 70 },
  { k: 'brief', label: 'av_tp_brief', w: 320, min: 120 },
  { k: 'gets', label: 'av_tp_reads', w: 170, min: 80 },
  { k: 'regs', label: 'av_tp_makes', w: 170, min: 80 },
  { k: 'add', label: '', w: 90, fix: true },
]
const names = (bs) => bs.map((b) => `${b.name}${b.type ? ` (${b.type})` : ''}`).join(', ')
const isAdd = (r) => r.kind === 'parameter' && r.group === 'lilak' && r.name === 'add' && r.enabled !== false

/** `who` is `id|branch|branchType` (branch empty: from the Run card). */
export default function TaskPane({ who, onClose }) {
  const [id, branch = '', btype = ''] = String(who || '').split('|')
  const [all, setAll] = useState(null)
  const [have, setHave] = useState(new Set())
  const [q, setQ] = useState('')
  const [scope, setScope] = useState(branch ? 'reads' : 'all')   // all · reads · makes (a branch's)
  const [say, setSay] = useState('')
  const readHave = () => loadFile(id).then((f) => setHave(new Set((f.rows || []).filter(isAdd).map((r) => String(r.value || '').trim())))).catch(() => {})
  useEffect(() => {
    loadTasks().then((d) => setAll(Array.isArray(d?.classes) ? d.classes : [])).catch((e) => { setAll([]); setSay(e.message) })
    readHave()
  }, [id])   // eslint-disable-line react-hooks/exhaustive-deps
  const hits = (bs) => bs.some((b) => (branch && b.name === branch) || (btype && b.type === btype))
  const shown = useMemo(() => (all || []).filter((c) => {
    if (scope === 'reads' && !hits(c.gets)) return false
    if (scope === 'makes' && !hits(c.registers)) return false
    const s = q.trim().toLowerCase()
    return !s || `${c.cls} ${txt(c.brief)} ${names(c.gets)} ${names(c.registers)}`.toLowerCase().includes(s)
  }).sort((a, b) => (b.doc - a.doc) || a.cls.localeCompare(b.cls)), [all, q, scope])   // eslint-disable-line react-hooks/exhaustive-deps
  const add = (cls) => {
    const fn = (rows) => addTask(rows, cls)
    const done = (msg) => { setSay(msg || tr('av_tp_added', cls)); readHave() }
    const detail = { id, fn, reply: done }
    window.dispatchEvent(new CustomEvent('lilak_flow:apply', { detail }))
    if (!detail.heard) {
      // No board of this file open to take it: into the file straight (marked changed, Init to check).
      loadFile(id).then((f) => saveFile(id, f.version, { rows: fn(f.rows) }))
        .then((r) => { if (r?.conflict) throw new Error(tr('av_changed_under')); setStale(id, true); done('') })
        .catch((e) => done(e.message))
    }
  }
  const { drag, sized } = useColumnWidths('lilak_flow.tasks.cols', COLS)
  const cols = sized(COLS.map((c) => ({ ...c, label: c.label && tr(c.label) })), Infinity)
  const scopes = branch ? ['reads', 'makes', 'all'] : []
  return (
    <div className="rl-edit">
      <RackActions onClose={onClose} extra={<>
        <input className="rl-in av-init-q" autoFocus value={q} placeholder={tr('av_tp_find')} onChange={(e) => setQ(e.target.value)} />
        {scopes.map((s) => (
          <button key={s} type="button" className={`rl-btn${scope === s ? ' on' : ''}`} aria-pressed={scope === s} onClick={() => setScope(s)}>{tr(`av_tp_s_${s}`)}</button>
        ))}
      </>} />
      <div className="rl-rec">
        <RackField label={tr('av_init_file')}><span className="rl-mono av-wrap">{id.split(':').pop()}</span></RackField>
        {branch ? <RackField label={tr('av_tp_branch')}><span className="rl-mono">{branch}</span>{btype ? <span className="rl-hint">{btype}</span> : null}</RackField> : null}
        <RackField label={tr('av_tp_list')}>
          {!all ? <span className="rl-hint">{tr('av_loading')}</span> : <span className="rl-hint">{tr('av_tp_count', shown.length, all.length)}</span>}
          {say ? <span className="rl-hint">{say}</span> : null}
        </RackField>
      </div>
      <RackTable cols={cols} onDrag={drag('')}>
        {shown.map((c) => (
          <RackRow key={c.cls} cols={cols} cell={{
            cls: <a className="rl-mono" href={`https://lilak-project.github.io/lilak_doxygen/class${c.cls}.html`} target="_blank" rel="noreferrer" title={tr('av_tp_doc')}>{c.cls}</a>,
            kind: <span className="rl-hint">{c.kind}</span>,
            brief: <span className="av-wrap" title={txt(c.brief)}>{txt(c.brief) || (c.doc ? '' : <span className="rl-hint">{tr('av_tp_nodoc')}</span>)}</span>,
            gets: <span className="rl-mono av-wrap">{names(c.gets)}</span>,
            regs: <span className="rl-mono av-wrap">{names(c.registers)}</span>,
            add: have.has(c.cls) ? <span className="rl-hint">{tr('av_tp_in')}</span>
              : <button type="button" className="rl-btn" onClick={() => add(c.cls)}>{tr('av_tp_add')}</button>,
          }} />
        ))}
      </RackTable>
      {all && !shown.length ? <div className="av-say">{tr('av_task_none')}</div> : null}
    </div>
  )
}
