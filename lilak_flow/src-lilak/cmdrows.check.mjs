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
