import './strings.js'
import './runner.css'
import { createRoot } from 'react-dom/client'
import { RackService } from 'racklist'
import 'racklist/rack.css'
import { tr } from 'lilak-ui/i18n.jsx'
import def from './def.jsx'
import DirView from './DirView.jsx'
import { LedgerView } from './Ledgers.jsx'
import RunsView, { ConfigView, openConfig, lastRuns, keyOf } from './RunsView.jsx'

// A run's kept inputs, read only, in an editor pane: who is `project#run#kind`.
// A project's ledger (<folder>_runs.tsv): who is the project.
const editors = { config: (tab, api) => <ConfigView who={tab.who} api={api} />, ledger: (tab, api) => <LedgerView who={tab.who} api={api} /> }

// The menu's pick row: on the run log, open the picked runs' kept inputs; on home, the kit's own.
const pick = (api) => {
  if (api.tab?.id === 'dirs') {
    const ids = (api.doc?.scripts || []).filter((s) => api.picked?.has(s.id)).map((s) => s.id)
    return (
      <button type="button" className="rl-btn" disabled={!ids.length} onClick={() => ids.forEach((id) => api.openItem(id))}>
        {tr('np_pick_open_n', ids.length)}</button>
    )
  }
  if (api.tab?.id !== 'runs') return null
  const runs = lastRuns.filter((r) => api.picked?.has(keyOf(r)))
  return (
    <button type="button" className="rl-btn" disabled={!runs.length} onClick={() => runs.forEach((r) => openConfig(api, r))}>
      {tr('np_pick_cfg_n', runs.length)}</button>
  )
}

// Home: the scripts by folder (or all in one list), as lilak flow's.
const tabs = [
  { id: 'dirs', lead: true, label: tr('np_tab_home'), render: (api) => <DirView api={api} /> },
  { id: 'runs', lead: true, label: tr('np_tab_runs'), render: (api) => <RunsView api={api} /> },
]

createRoot(document.getElementById('root')).render(<RackService def={def} slots={{ editors, pick, tabs }} />)
