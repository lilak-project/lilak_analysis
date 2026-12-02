import { useCallback, useEffect, useState } from 'react'
import { tr } from 'lilak-ui/i18n.jsx'
import { RackActions, RackField, RackTable, RackRow, useColumnWidths } from 'racklist'
import { loadInit } from './api.js'
import { envOf, useRunState } from './toolstate.js'

const COLS = [
  { k: 'k', label: 'av_init_k', w: 320, min: 120 },
  { k: 'v', label: 'av_init_v', w: 420, min: 120 },
]

/** A file's parameters as LILAK holds them after Init: includes read, references, conditions and
 *  e{…} applied. A dry Init (no output, no log kept), with the board's e{…} values. Read only. */
export default function InitView({ id, onClose }) {
  const [got, setGot] = useState(null)
  const [q, setQ] = useState('')
  const rs = useRunState(id)
  const run = useCallback(() => {
    let live = true
    setGot(null)
    loadInit(id, envOf(id)).then((d) => live && setGot(Array.isArray(d?.pars) ? d : { error: tr('av_old_server') })).catch((e) => live && setGot({ error: e.message }))
    return () => { live = false }
  }, [id])
  useEffect(() => run(), [run])
  const env = Object.entries(envOf(id)).filter(([, v]) => v)
  const shown = (got?.pars || []).filter(([k, v]) => `${k} ${v}`.toLowerCase().includes(q.trim().toLowerCase()))
  const { drag, sized } = useColumnWidths('lilak_flow.init.cols', COLS)
  const cols = sized(COLS.map((c) => ({ ...c, label: tr(c.label) })), Infinity)
  // A rack record: the bar (find, Run, tool, close), then labelled rows — the file, then its values.
  return (
    <div className="rl-edit">
      <RackActions onClose={onClose} extra={<>
        <input className="rl-in av-init-q" value={q} placeholder={tr('av_init_find')} onChange={(e) => setQ(e.target.value)} />
        {/* Init done: what is next is a Run — the board's own button, pressed from here. */}
        <button type="button" className={`rl-btn${rs?.sure ? ' bad' : ' av-go'}`} disabled={!rs || rs.off} title={rs?.title || tr('av_run_open_board')}
          onClick={() => window.dispatchEvent(new CustomEvent('lilak_flow:press', { detail: { id } }))}>{rs?.label || 'Run'}</button>
      </>} />
      <div className="rl-rec">
        <RackField label={tr('av_init_file')}>
          <span className="rl-mono av-wrap" title={id}>{id.split(':').pop()}</span>
          {env.length ? <span className="rl-hint">{env.map(([k, v]) => `${k}=${v}`).join(' ')}</span> : null}
        </RackField>
        <RackField label={tr('av_init_vals')}>
          {!got ? <span className="rl-hint">{tr('av_init_running')}</span>
            : got.error ? <span className="av-init-bad">{tr('av_failed', got.error)}</span>
              : !got.pars?.length ? <div className="av-init-box"><span className="av-init-bad">{tr('av_init_none', got.returncode)}</span><pre className="av-init-tail">{got.tail}</pre></div>
                : <span className="rl-hint">{tr('av_init_count', shown.length, got.pars.length)}</span>}
        </RackField>
      </div>
      {!!got?.pars?.length && (
        <RackTable cols={cols} onDrag={drag('')}>
          {shown.map(([k, v], i) => <RackRow key={i} cols={cols} cell={{ k: <span className="rl-mono">{k}</span>, v: <span className="rl-mono av-wrap">{v}</span> }} />)}
        </RackTable>
      )}
    </div>
  )
}
