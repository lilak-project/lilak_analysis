/** si_mapping — the declaration. An item is one mapping: an experiment's silicon detectors and how
 *  each is wired to the electronics. Its own tab (Mapping.jsx) is where it is drawn and edited. */
import './strings.js'
import { tr } from 'lilak-ui/i18n.jsx'
import { IconButton } from 'racklist'
import { boardTab, make } from './api.js'

const types = (r) => Object.entries(Object.groupBy(r.detectors || [], (d) => d.type || '?')).map(([t, l]) => `${t} ${l.length}`).join(' · ')
const count = (kind) => (r) => (r.boards || []).filter((b) => b.kind === kind).length

export default {
  name: 'si_mapping', title: tr('si_title'), unit: tr('si_unit'), key: 'si',
  item: {
    key: 'mappings', noun: tr('si_noun'), label: 'name',
    order: { k: 'updatedAt', dir: -1 },
    // Made at once with LILAK's default tables, and its board opened beside its editor.
    create: async () => { const m = await make({ name: tr('si_new_name') }); return { id: m.id, label: m.name, tab: boardTab(m) } },
    actions: (f, _, ctx) => (f.id && ctx?.openTab
      ? <IconButton icon="flow" title={tr('si_open')} onClick={() => ctx.openTab(boardTab(f))} /> : null),
    fields: [
      { k: 'name', label: tr('si_name'), type: 'text', bulk: false, col: { w: 240, min: 120 }, tone: 'ink',
        cell: (r, ctx) => (ctx.openTab ? <button type="button" className="rl-lnk" title={tr('si_open')}
          onClick={(e) => { e.stopPropagation(); ctx.openTab(boardTab(r)) }}>{r.name}</button> : r.name) },
      { k: 'what', label: tr('si_detectors'), get: types, type: 'text', col: { w: 170, min: 80 } },
      { k: 'merging', label: 'merging', get: count('merging'), type: 'number', col: { w: 72, min: 50 }, tone: 'dim' },
      { k: 'zap', label: 'ZAP', get: count('zap'), type: 'number', col: { w: 52, min: 40 }, tone: 'dim' },
      { k: 'cobo', label: 'CoBo', get: count('cobo'), type: 'number', col: { w: 56, min: 40 }, tone: 'dim' },
      { k: 'origin', label: tr('si_origin'), type: 'text', edit: false, col: { w: 300, min: 100, drop: 1000 }, tone: 'dim' },
      { k: 'note', label: tr('si_note'), type: 'longtext', rows: 4, col: { w: 200, min: 80, drop: 1200 }, tone: 'dim' },
      { k: 'updatedAt', label: tr('si_updated'), type: 'text', get: (r) => (r.updatedAt || '').slice(0, 16).replace('T', ' '), col: { w: 130, min: 90 }, tone: 'dim' },
    ],
  },
}
