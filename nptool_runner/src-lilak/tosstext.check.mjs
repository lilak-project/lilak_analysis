// node src-lilak/tosstext.check.mjs — "> LILAK"'s file text and place.
import assert from 'node:assert/strict'
import { tossText, tossPlace } from './tosstext.js'

// Two projects with the same last name (setA/demo, setB/demo), run 1 of each: two files.
const a = tossPlace('setA/demo', 1), b = tossPlace('setB/demo', 1)
assert.notEqual(a.id, b.id)
assert.equal(a.id, 'nptool_runner:setA/demo/demo_0001_drift.mac')
assert.equal(tossPlace('jungwoo/atomx_12C', 6).folder, 'jungwoo/atomx_12C')

// The text: only the drift task, no include, Mapping none, the run's output read.
const tpl = `lilak/run  1000
lilak/add  AToMX
lilak/add  ATNPFlatDriftElectronTask
lilak/add  ATPadResponseTask
<micoromegas_configs  config_atomx.mac
LKRun/RunID  2  # run number
LKRun/OutputPath  data
LKRun/Tag  digi
#ATNPFlatDriftElectronTask/InputFileName  old.flat.root
ATNPFlatDriftElectronTask/InputFileName  data_nptool/x.flat.root
ATNPFlatDriftElectronTask/TreeName  SimulatedTree
ATNPFlatDriftElectronTask/RequireMappedPad  true
ATPadResponseTask/YMax  4096
`
const t = tossText(tpl, { output: '/d/x_0006.flat.root', run: 6, label: 'L', project: 'p/x' })
assert.ok(!/ATPadResponseTask/.test(t.replace(/^#.*$/mg, '')), 'other tasks gone')
assert.ok(!/^\s*</m.test(t), 'no include')
assert.match(t, /^atomx\/Mapping {2}none/m)
assert.match(t, /^ATNPFlatDriftElectronTask\/InputFileName {2}\/d\/x_0006\.flat\.root$/m)
assert.equal((t.match(/InputFileName/g) || []).length, 1)
assert.match(t, /^ATNPFlatDriftElectronTask\/RequireMappedPad {2}false/m)
assert.match(t, /^LKRun\/RunID {2}6/m)
assert.match(t, /^LKRun\/Tag {2}drift/m)
assert.match(t, /^LKRun\/OutputPath {2}data_reco\b/m)   // the folder toss.js makes, whatever the template said
assert.equal((t.match(/OutputPath/g) || []).length, 1)
console.log('tosstext ok')
