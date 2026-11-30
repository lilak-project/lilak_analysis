// Service command mode (racklist cmdkeys.js) moves over `.rl-tab-body .rl-row.rl-hit` and opens a row
// with Enter as a right click: every list row here must carry rl-hit and open on contextmenu.
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const src = (f) => readFileSync(new URL(f, import.meta.url), 'utf8')
for (const f of ['DirView.jsx', 'RunsView.jsx']) {
  const rows = src(f).split('<RackRow').slice(1).map((r) => r.slice(0, r.indexOf('cell={')))
  assert.ok(rows.length, `${f}: no rows`)
  for (const r of rows) {
    assert.match(r, /rl-hit/, `${f}: a row without rl-hit`)
    assert.match(r, /onContextMenu/, `${f}: a row Enter cannot open`)
  }
}
console.log('cmd rows ok')
// The "Command mode · service" word sits in RackService's foot (racklist service.jsx, useCmdKeys):
// lilak flow gets it only while it is drawn by RackService.
assert.match(src('main.jsx'), /<RackService\b/, 'main.jsx: not drawn by RackService (no command-mode word in the foot)')
assert.match(readFileSync(new URL('../../../lilak_rack/racklist/service.jsx', import.meta.url), 'utf8'), /rl-foot-cmd/, 'racklist: no command-mode word in the foot')
console.log('cmd foot ok')
