/**
 * lilak_flow — the declaration. An item is a LILAK parameter file under
 * $LILAK_PATH, found by the backend on each load; the file is the original and
 * only its tags and note are kept here. One with a run in it (a `lilak` or
 * `LKRun` group) opens as a flow board, any other as its parameters.
 */
import './strings.js'
import { tr } from 'lilak-ui/i18n.jsx'
import 'racklist'            // its words (rk_tags) before this declaration reads them
import { loadItems, saveItems } from './api.js'
import { askNewFile } from './NewFile.jsx'
import ParamEdit from './ParamEdit.jsx'
import { BOARD_NEXT } from './toss.jsx'
import { freshGuide } from './Guide.jsx'
import { useEffect, useState } from 'react'
import { useTool, toggleTool, toggleLock, useLocked, toggleCompact, useCompact, useLockTries, useScope } from './toolstate.js'
import { press } from 'racklist'

/** The editor's top bar: the toolbox, as note has it, and the flow board for a file with a run. */
function Bar({ f, ctx }) {
  const locked = useLocked(f.id)
  const compact = useCompact()
  // A try to change the locked file blinks the unlock button (each try starts it again).
  const tries = useLockTries(f.id)
  const [blink, setBlink] = useState(0)
  useEffect(() => {
    if (!tries) return undefined
    setBlink(tries)
    const t = setTimeout(() => setBlink(0), 650)   // one turn of the light (flowmap.css av-blink)
    return () => clearTimeout(t)
  }, [tries])
  const onBoard = (ctx?.tab?.id ?? ctx?.tab) === `flow:${f.id}`   // ctx.tab: the tab in sight
  // The guide for what the editor shows: the Input or Output File card picked on the board, else the
  // whole run (run → input → output).
  const scope = useScope(f.id)
  const which = scope?.file?.role || (scope?.cls ? `cls:${scope.cls}` : 'run')
  // A guide there is for the whole file (no card picked, or Parameter Container), the Run card, the
  // Input and Output File cards, and a task or detector card (its class's parameters, from LILAK's
  // meta/docs); another card (a branch, the others …) has none: no button.
  const guided = !scope || !!scope.file || !!scope.cls || (scope.groups || []).includes('LKRun')
  const named = scope?.cls || tr(`av_g_card_${which}`)
  // A file the new-file dialog made from another service's ask (toss.jsx) comes back opened here only: its board too.
  useEffect(() => {
    if (!ctx?.openTab || !f.flow || sessionStorage.getItem(BOARD_NEXT) !== f.id) return
    sessionStorage.removeItem(BOARD_NEXT)
    ctx.openTab({ id: `flow:${f.id}`, kind: 'view', view: 'flow', who: f.id, label: f.name })
  }, [f.id, f.flow])   // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <>
      {/* First on the left, for every file (coloured, as unlock and full are): off while its board is
          the tab in sight, and for a file with no run (it has no board). The toolbox is the kit's tool
          button on the right (item.tool). */}
      {ctx?.openTab ? (
        <button type="button" className="rl-btn av-bar-btn av-flow-btn" disabled={onBoard || !f.flow} title={f.flow ? '' : tr('av_no_board')}
          onClick={() => ctx.openTab({ id: `flow:${f.id}`, kind: 'view', view: 'flow', who: f.id, label: f.name })}>
          {tr('av_open_board')}
        </button>
      ) : null}
      <button key={blink} type="button" className={`rl-btn av-bar-btn${locked ? ' on' : ''}${blink ? ' av-blink' : ''}`} aria-pressed={locked} title={tr(locked ? 'av_unlock_hint' : 'av_lock_hint')}
        {...press(() => toggleLock(f.id))}>{tr(locked ? 'av_unlock' : 'av_lock')}</button>
      <button type="button" className={`rl-btn av-bar-btn${compact ? ' on' : ''}`} aria-pressed={compact} title={tr(compact ? 'av_full_hint' : 'av_compact_hint')}
        {...press(toggleCompact)}>{tr(compact ? 'av_full' : 'av_compact')}</button>
      {f.flow && guided && ctx?.openEdit ? (
        <button type="button" className="rl-btn av-bar-btn av-guide-btn" title={scope?.cls ? tr('av_g_hint_cls', scope.cls) : tr(`av_g_hint_${which}`)}
          onClick={() => { freshGuide(which, f.id); ctx.openEdit({ id: `guide:${which}:${f.id}`, kind: 'guide', who: `${which}|${f.id}`, label: `${tr('av_g_tab')} · ${named}` }) }}>
          Guide
        </button>
      ) : null}
    </>
  )
}
const bar = (f, setF, ctx) => (f.id ? <Bar f={f} ctx={ctx} /> : null)

export default {
  name: 'lilak_flow', title: tr('av_title'), unit: tr('av_unit'), key: 'av',
  source: { load: loadItems, save: saveItems },
  trash: false,
  item: {
    // No home tab: the folders tab lists the files (by folder, or all of them).
    key: 'flows', noun: tr('av_noun'), allLabel: tr('av_tab_home'), tabId: 'home', listTab: false, label: 'name',
    order: { k: 'updated', dir: -1 },
    actions: bar,
    // The tool button on the right opens this editor's own toolbox (ParamEdit's), not the kit's: its
    // info tab holds revert and the star (#tool, RACK 2026-11-30).
    tool: () => { const t = useTool(); return { on: !!t, onPress: toggleTool, title: tr('av_toolbox_hint') } },
    lock: () => true,      // a file is not deleted from here: the list would only find it again
    clone: false,          // a copy is a new file: the toolbox's clone asks where it goes
    // +new asks where the file goes, makes it, and the kit opens it.
    create: async () => {
      // The dialog makes it (from LKRun's template, a few lines or a favourite; its input set).
      const made = await askNewFile({ title: tr('av_new_title'), withTemplate: true })
      if (!made) return null
      // A file with a run: its flow board opens beside its editor.
      return { id: made.id, label: made.name, tab: { id: `flow:${made.id}`, kind: 'view', view: 'flow', who: made.id, label: made.name } }
    },
    fields: [
      { k: 'name', label: tr('av_f_name'), type: 'text', edit: false, col: { w: 220, min: 120 }, tone: 'ink' },
      { k: 'project', label: tr('av_f_project'), type: 'text', edit: false, col: { w: 90, min: 60 }, tone: 'dim' },
      { k: 'folder', label: tr('av_f_folder'), type: 'text', edit: false, col: { w: 90, min: 60, drop: 1000 }, tone: 'dim' },
      { k: 'flow', label: tr('av_f_flow'), type: 'check', edit: false, col: { w: 44, min: 36 } },
      { k: 'count', label: tr('av_f_count'), type: 'number', edit: false, col: { w: 60, min: 44 }, tone: 'dim' },
      { k: 'updated', label: tr('av_f_updated'), type: 'text', edit: false, col: { w: 130, min: 90 }, tone: 'dim' },
      { k: 'created', label: tr('av_f_created'), type: 'text', edit: false, col: { w: 130, min: 90, drop: 1200 }, tone: 'dim' },
      { k: 'path', label: tr('av_f_path'), type: 'text', mono: true, edit: false, col: { w: 300, min: 120, drop: 1100 }, tone: 'dim' },
      { k: 'tags', label: tr('rk_tags'), type: 'tags', bulk: true, edit: false, col: { w: 140, min: 60 }, tone: 'dim' },
      { k: 'note', label: tr('av_f_note'), type: 'longtext', rows: 3, edit: false },
      { k: 'pars', label: tr('av_open_pars'), type: 'text', store: false, when: (r, { draft }) => !draft,
        edit: (p) => <ParamEdit flow={p.rec} ctx={p.ctx} patch={p.patch} fieldCtx={p.ctx} /> },
    ],
  },
  classes: [{ k: 'tags', label: tr('rk_tags'), field: 'tags' }],
}
