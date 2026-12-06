// node src-lilak/tosstext.check.mjs — "> LILAK"'s file text and place.
import assert from 'node:assert/strict'
import { kindOf, tossText, tossPlace } from './tosstext.js'

// Two projects with the same last name (setA/demo, setB/demo), run 1 of each: two files.
const a = tossPlace('setA/demo', 1), b = tossPlace('setB/demo', 1)
assert.notEqual(a.id, b.id)
assert.equal(a.id, 'nptool_runner:setA/demo/demo_0001_drift.mac')
assert.equal(tossPlace('jungwoo/atomx_12C', 6).folder, 'jungwoo/atomx_12C')

// The text: the template's tasks, its include by absolute path, Mapping none last, the run's output read.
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
assert.ok(/^lilak\/add\s+ATPadResponseTask/m.test(t) && /^ATPadResponseTask\/YMax/m.test(t), "the template's other tasks kept")
assert.ok(!/^\s*</m.test(t), 'an include not found is left out')
const ti = tossText(tpl, { output: '/d/x_0006.flat.root', run: 6, label: 'L', project: 'p/x', includes: { 'config_atomx.mac': '/L/atomx/m/config_atomx.mac' } })
assert.match(ti, /^<micoromegas_configs {2}\/L\/atomx\/m\/config_atomx\.mac/m, 'include by its absolute path')
assert.ok(ti.indexOf('atomx/Mapping  none') > ti.indexOf('<micoromegas_configs'), 'Mapping none after the include')
assert.match(t, /^atomx\/Mapping {2}none/m)
assert.match(t, /^ATNPFlatDriftElectronTask\/InputFileName {2}\/d\/x_0006\.flat\.root$/m)
assert.equal((t.match(/InputFileName/g) || []).length, 1)
assert.match(t, /^ATNPFlatDriftElectronTask\/RequireMappedPad {2}false/m)
assert.match(t, /^LKRun\/RunID {2}6/m)
assert.match(t, /^LKRun\/Tag {2}drift/m)
assert.match(t, /^LKRun\/OutputPath {2}data_reco\b/m)   // the folder toss.js makes, whatever the template said
assert.equal((t.match(/OutputPath/g) || []).length, 1)
console.log('tosstext ok')

assert.equal(kindOf('jungwoo/atomx_12C'), 'atomx')
console.log('kind: ok')

import { withInput } from './tosstext.js'
const wi = withInput('LKRun/Name x\nLKRun/SearchRun mfm\n# LKRun/InputFile a\nlilak/add T\n', '/d/f.root')
assert.ok(wi.includes('LKRun/InputFile  /d/f.root') && wi.includes('# LKRun/SearchRun mfm') && wi.split('\n').filter((l) => l.startsWith('LKRun/InputFile')).length === 1, wi)
assert.equal(withInput('LKRun/Name x\nlilak/add T', '/f').split('\n')[1], 'LKRun/InputFile  /f')
console.log('input: ok')
