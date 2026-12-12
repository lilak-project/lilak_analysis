import './strings.js'
import { createRoot } from 'react-dom/client'
import { RackService } from 'racklist'
import 'racklist/rack.css'
import def from './def.jsx'
import FlowView from './FlowView.jsx'
import DirView from './DirView.jsx'
import RunsView, { RunOut, openRun, lastRuns } from './RunsView.jsx'
import CodeView from './CodeView.jsx'
import InitView from './InitView.jsx'
import TaskPane from './TaskPane.jsx'
import LogView from './LogView.jsx'
import Guide from './Guide.jsx'
import { tr } from 'lilak-ui/i18n.jsx'
import { newFile, logbookProject } from './api.js'
import { askNewFile } from './NewFile.jsx'
import { takeToss, askToss } from './toss.jsx'

// A run sent from nptool runner ("> LILAK"): taken from the address before the rack reads it, asked once the page is up.
const toss = takeToss()

const fileOf = (tab, api) => (api.doc?.flows || []).find((r) => r.id === tab.who)
const views = {
  flow: (tab, api) => <FlowView flow={fileOf(tab, api)} api={api} />,
}
// A class's header or source, read only, in an editor pane beside the parameters: who is `LKRun.h` or `LKRun.cpp`.
// A file's parameters after Init, read only: who is the file's id.
const editors = {
  code: (tab) => { const [cls, kind] = (tab.who || '').split('.'); return <CodeView cls={cls} kind={kind} /> },
  init: (tab, api) => <InitView id={tab.who} onClose={() => api.closeEdit(tab.id)} />,
  // Adding a task to a run, beside its board: who is `id|branch|branchType` (from the Run card's + or a branch card).
  tasks: (tab, api) => <TaskPane key={tab.who} who={tab.who} onClose={() => api.closeEdit(tab.id)} />,
  // A logbook log this page wrote (an Init or Run): who is its id.
  log: (tab) => <LogView svc="logbook" proj={logbookProject()} id={tab.who} />,
  // Another service's record: who is `svc/proj/id` (the parameters set a run used).
  // A card's guide (run, inputfile, outputfile) for a file: who is `which|id`.
  guide: (tab, api) => { const [which, ...id] = (tab.who || '').split('|'); return <Guide which={which} id={id.join('|')} api={api} /> },
  // One Init or Run done here (the run log tab): who is its rid.
  runlog: (tab, api) => <RunOut rid={tab.who} api={api} />,
  rec: (tab) => { const [svc, proj, ...id] = (tab.who || '').split('/'); return <LogView svc={svc} proj={proj} id={id.join('/')} /> },
}

// The menu's pick row, for what the tab in sight lists. Files (home): open each one's editor, or its
// flow board (one with a run), or put several in one new file. Runs (run log): open each one's output.
const pick = (api) => {
  const n = api.picked?.size || 0
  if (api.tab?.id === 'runs') {
    const runs = lastRuns.filter((r) => api.picked.has(r.rid))
    return (
      <button type="button" className="rl-btn" disabled={!runs.length} onClick={() => runs.forEach((r) => openRun(api, r))}>
        {tr('av_pick_out_n', runs.length)}</button>
    )
  }
  const files = (api.doc?.flows || []).filter((f) => api.picked?.has(f.id))
  return (
    <>
      <button type="button" className="rl-btn" disabled={!files.length} onClick={() => files.forEach((f) => api.openItem(f.id))}>
        {tr('av_pick_edit_n', files.length)}</button>
      <button type="button" className="rl-btn" disabled={!files.some((f) => f.flow)}
        onClick={() => files.filter((f) => f.flow).forEach((f) => api.openTab({ id: `flow:${f.id}`, kind: 'view', view: 'flow', who: f.id, label: f.name }))}>
        {tr('av_pick_flow_n', files.filter((f) => f.flow).length)}</button>
      <button type="button" className="rl-btn" disabled={n < 2} title={tr('av_merge_hint')}
        onClick={async () => {
          const where = await askNewFile({ title: tr('av_merge') })
          if (!where) return
          try {
            const made = await newFile({ ...where, ids: files.map((f) => f.id) })
            await api.reload()
            api.openItem(made.id)
          } catch (e) { api.setNote(e.message) }
        }}>{tr('av_merge_btn')}</button>
    </>
  )
}

// Home: the files, by folder or all together.
const tabs = [
  { id: 'dirs', lead: true, label: tr('av_tab_dirs'), render: (api) => <DirView api={api} /> },
  // Every Init and Run done here, the last first.
  { id: 'runs', lead: true, label: tr('av_tab_runs'), render: (api) => <RunsView api={api} /> },
]

createRoot(document.getElementById('root')).render(<RackService def={def} slots={{ views, editors, pick, tabs }} />)
if (toss) askToss(toss)
