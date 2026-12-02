/**
 * nptool_runner — the declaration. An item is a project's run script (run_<name>.sh MODE) under
 * the nptool projects root, found by the backend on each load; the script stays the project's own,
 * and only its tags and note are kept here. Opening one: run it, follow it, edit its inputs.
 */
import './strings.js'
import { tr } from 'lilak-ui/i18n.jsx'
import 'racklist'
import { loadItems, saveItems } from './api.js'
import { RunBar, RunOut, Inputs, Recent } from './ScriptView.jsx'
import { setEdCtx } from './edctx.js'

export default {
  name: 'nptool_runner', title: tr('np_title'), unit: tr('np_unit'), key: 'np',
  source: { load: loadItems, save: saveItems },
  trash: false,
  item: {
    // No list tab: home (DirView) lists the scripts by folder, or all of them.
    key: 'scripts', noun: tr('np_noun'), allLabel: tr('np_tab_home'), tabId: 'home', listTab: false, label: 'name',
    order: { k: 'project', dir: 1 },
    lock: () => true,        // a script is the project's: never deleted from here
    clone: false,
    canAdd: () => false,
    // The top bar: how to run it (mode, events, seed, Run); the Run field below follows the run.
    actions: (f, setF, ctx) => { setEdCtx(ctx); return f.id ? <RunBar s={f} /> : null },
    // Every field's title in the service's colour.
    applies: () => ({ color: 'var(--rk-brand, #c2410c)', fields: null }),     // no +new: a new script comes from the project's own generator (make_scripts_*.py)
    fields: [
      // On top: the run in progress (started from the bar).
      { k: 'run', label: tr('np_f_run'), type: 'text', store: false, when: (r, { draft }) => !draft,
        edit: (p) => <RunOut s={p.rec} /> },
      { k: 'name', label: tr('np_f_name'), type: 'text', edit: false, col: { w: 260, min: 140 }, tone: 'ink' },
      { k: 'project', label: tr('np_f_project'), type: 'text', edit: false, col: { w: 170, min: 90 }, tone: 'dim' },
      { k: 'label', label: tr('np_f_label'), type: 'text', edit: false, col: { w: 220, min: 100, drop: 1000 }, tone: 'dim' },
      { k: 'kind', label: tr('np_f_kind'), type: 'text', edit: false, col: { w: 170, min: 60 }, tone: 'dim' },
      { k: 'events', label: tr('np_f_events'), type: 'number', edit: false, col: { w: 80, min: 50 }, tone: 'dim' },
      { k: 'updated', label: tr('np_f_updated'), type: 'text', edit: false, col: { w: 130, min: 90, drop: 1100 }, tone: 'dim' },
      { k: 'tags', label: tr('rk_tags'), type: 'tags', bulk: true, col: { w: 140, min: 60 }, tone: 'dim' },
      { k: 'note', label: tr('np_f_note'), type: 'longtext', rows: 1 },
      { k: 'inputs', label: tr('np_inputs'), type: 'text', store: false, when: (r, { draft }) => !draft,
        edit: (p) => <Inputs s={p.rec} /> },
      { k: 'runs', label: tr('np_recent'), type: 'text', store: false, when: (r, { draft }) => !draft,
        edit: (p) => <Recent s={p.rec} /> },
    ],
  },
  classes: [{ k: 'tags', label: tr('rk_tags'), field: 'tags' }],
}
