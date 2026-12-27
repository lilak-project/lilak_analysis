/**
 * lilak flow's toolbox: the tabs of racklist's RackToolbox beside a parameter
 * file's editor. A tool is { id, label (an i18n key), Body } and its Body gets
 * the ctx ParamEdit builds:
 *
 *   flow      the record: name, project, folder, path, dates, count, tags, note
 *   patch     (fields) => void, a change to the record (the kit's save stores it)
 *   fieldCtx  what the kit hands a field (the tag box needs it)
 *   file      { backups }, and reload(), restore(), copyTo(title, name) — saving is automatic
 *   view      the view now, and show(view)
 *   rows      the rows' operations on what is picked: add, comment, off, remove, move, copy, paste, some, raw
 *   doc(g)    LILAK's class reference for a group name
 */
import { tr } from 'lilak-ui/i18n.jsx'
import { RackField, PathLine, McpRoute, RackStar, IconButton, BoxActs, BoxNote, BoxSec, typeOf, press, isFav, withFav } from 'racklist'
import './strings.js'
import { hhmm } from './history.js'
import { Ico } from 'racklist/iconbutton.jsx'

/** A tool's button and a line saying what it does. */
function Tool({ k, on, off, go }) {
  return (
    <li>
      <button type="button" className={`rl-btn av-tbtn${on ? ' on' : ''}`} disabled={off} {...press(go)}>{tr(`av_t_${k}`)}</button>
      <span className="av-tdesc">{tr(`av_d_${k}`)}</span>
    </li>
  )
}

const TAGS = { k: 'tags', type: 'tags', label: 'tags' }
const FAVS = { item: { fields: [TAGS] } }   // the star is the tag `favorite` in tags (racklist isFav)

const info = {
  id: 'info', label: 'av_info',
  Body({ flow, patch, fieldCtx, revert, locked }) {
    const T = typeOf(TAGS)
    return (
      <>
        <BoxActs>
          {/* As home's star: the file's record, not the file, so a locked file takes it too. */}
          <RackStar on={isFav(FAVS, flow)} onToggle={() => patch({ tags: withFav(FAVS, flow, !isFav(FAVS, flow)).tags })} />
          <IconButton icon="arrow-counter-clockwise" title={`${tr('av_revert')} — ${tr('av_revert_hint')}`} disabled={locked} {...press(revert)} />
        </BoxActs>
        <BoxSec id="flow-props" label={tr('av_sec_props')}>
          <div className="rl-rec">
            <RackField label={tr('rk_tags')}>
              {locked ? (flow.tags || []).join(', ') : <T.Edit value={flow.tags || []} onChange={(v) => patch({ tags: v })} field={TAGS} ctx={fieldCtx} rec={flow} patch={patch} />}
            </RackField>
            <RackField label={<span title={tr('av_info_save')}>{tr('av_f_note')}</span>}>
              <textarea className="rl-in rl-grow" rows={3} style={{ width: '100%', height: 'auto' }} value={flow.note || ''} readOnly={locked}
                onChange={(e) => patch({ note: e.target.value })} />
            </RackField>
            <RackField label={tr('av_f_project')}>{flow.project}{flow.folder ? <span className="rl-hint">/ {flow.folder}</span> : null}</RackField>
            <RackField label={tr('av_f_count')}>{flow.count}{flow.flow ? <span className="rl-hint">{tr('av_has_run')}</span> : null}</RackField>
            <RackField label={tr('av_f_updated')}>{flow.updated}</RackField>
            <RackField label={tr('av_f_created')}>{flow.created}</RackField>
          </div>
        </BoxSec>
        {/* Which MCP connection reaches this project (racklist McpRoute), the record's address, the file's. */}
        <BoxSec id="address" label={tr('rk_box_address')}>
          <div className="rl-rec">
            <McpRoute />
            <PathLine kind="flows" id={flow.id} />
            <RackField label={tr('av_f_path')}><span className="rl-mono av-wrap">{flow.path}</span></RackField>
          </div>
        </BoxSec>
      </>
    )
  },
}

const fileTool = {
  id: 'file', label: 'av_tool_file',
  Body({ file, flow, locked }) {
    return (
      <>
        <BoxSec id="flow-file" label={tr('av_tool_file')}><ul className="rl-tlist">
        <Tool k="reload" go={file.reload} />
        <Tool k="restore" off={locked || !file.backups} go={file.restore} />
        <Tool k="clone" go={() => file.copyTo(tr('av_t_clone'), `copy_of_${flow.name}`)} />
        <Tool k="saveas" go={() => file.copyTo(tr('av_t_saveas'), flow.name)} />
        </ul></BoxSec>
        {/* This tab's record: the file as opened, then as it stood after each spell of editing. */}
        <BoxSec id="flow-hist" label={tr('av_hist')} n={file.history.length}>
          <ul className="rl-tlist">
            {file.history.map((h, i) => (
              <li key={h.at}>
                <button type="button" className="rl-btn av-tbtn" disabled={locked} {...press(() => file.back(h))}>{hhmm(h.at)}</button>
                <span className="av-tdesc">{i === 0 ? tr('av_hist_first') : tr('av_hist_after', h.text.split('\n').filter(Boolean).length)}</span>
              </li>
            ))}
          </ul>
          {file.history.length < 2 && <p className="rl-tempty">{tr('av_hist_none')}</p>}
        </BoxSec>
      </>
    )
  },
}

const VIEWS = ['table', 'group', 'rich', 'raw']
const viewTool = {
  id: 'view', label: 'av_tool_view',
  Body({ view }) {
    const grouped = view.now !== 'group'
    return (
      <>
        <BoxSec id="flow-look" label={tr('av_tool_view')}><ul className="rl-tlist">
          {VIEWS.map((v) => <Tool key={v} k={`v_${v}`} on={view.now === v} go={() => view.show(v)} />)}
        </ul></BoxSec>
        <BoxSec id="flow-size" label={tr('av_sec_size')}><ul className="rl-tlist">
        <Tool k="open_all" off={grouped || !view.shut.size} go={() => view.setShut(new Set())} />
        <Tool k="shut_all" off={grouped} go={() => view.setShut(new Set(view.groups()))} />
        <li><span className="av-tsize">
          <button type="button" className="rl-btn rl-key" disabled={!view.smaller} {...press(() => view.smaller && view.smaller())}><Ico name="minus" /></button>
          <span className="rl-mono">{Math.round(view.size * 100)}%</span>
          <button type="button" className="rl-btn rl-key" disabled={!view.bigger} {...press(() => view.bigger && view.bigger())}><Ico name="plus" /></button>
        </span>
        <span className="av-tdesc">{tr('av_d_size')}</span></li>
        </ul></BoxSec>
      </>
    )
  },
}

const parTool = {
  id: 'par', label: 'av_tool_par',
  badge: ({ rows }) => (rows.some ? rows.some : null),
  Body({ rows: r, locked }) {
    const off = r.raw || locked, none = off || !r.some
    return (
      <>
        {r.raw ? <BoxNote>{tr('av_par_raw')}</BoxNote> : null}
        {locked ? <BoxNote>{tr('av_locked_tip')}</BoxNote> : null}
        <BoxSec id="flow-rows" label={tr('av_tool_par')}><ul className="rl-tlist">
        <Tool k="par" off={off} go={r.addPar} />
        <Tool k="comment" off={off} go={r.addComment} />
        <Tool k="off" off={none} go={r.off} />
        <Tool k="remove" off={none} go={r.remove} />
        <Tool k="up" off={none} go={() => r.move(-1)} />
        <Tool k="down" off={none} go={() => r.move(1)} />
        <Tool k="top" off={none} go={() => r.move('top')} />
        <Tool k="end" off={none} go={() => r.move('end')} />
        <Tool k="copy" off={r.raw || !r.some} go={r.copy} />
        <Tool k="paste" off={off || !r.clip} go={r.paste} />
        </ul></BoxSec>
      </>
    )
  },
}

export const TOOLS = [info, fileTool, viewTool, parTool]
export { VIEWS }
