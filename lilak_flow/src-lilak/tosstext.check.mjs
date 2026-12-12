// node src-lilak/tosstext.check.mjs — "> LILAK"'s file text and place.
import assert from 'node:assert/strict'
import { kindOf, tossText, tossPlace, searchOf } from './tosstext.js'

// Two projects with the same last name (setA/demo, setB/demo), run 1 of each: two files.
const a = tossPlace('setA/demo', 1), b = tossPlace('setB/demo', 1)
assert.notEqual(a.id, b.id)
assert.equal(a.id, 'nptool_runner:setA/demo/demo_0001_drift.mac')
assert.equal(tossPlace('jungwoo/atomx_12C', 6).folder, 'jungwoo/atomx_12C')

// The template: tasks, an include, the old input.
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
// Searched (the default): no include, no InputFileName, LKRun finds <Name>_<RunID>.<tag>.root in the run's data folder.
const out = '/N/Projects/jungwoo/atomx_34Ar/data/atomx_34Ar_0021.flat.root'
const tplN = tpl.replace('LKRun/RunID', 'LKRun/Name  atomx\nLKRun/RunID')
const t = tossText(tplN, { output: out, run: 21, label: 'L', project: 'jungwoo/atomx_34Ar' })
assert.ok(/^lilak\/add\s+ATPadResponseTask/m.test(t) && /^ATPadResponseTask\/YMax/m.test(t), "the template's other tasks kept")
assert.ok(!/^\s*</m.test(t), 'no include')
assert.ok(!/InputFileName/.test(t), 'no InputFileName when searched')
assert.match(t, /^LKRun\/Name {2}atomx_34Ar\b/m)
assert.equal((t.match(/^LKRun\/Name\b/gm) || []).length, 1)
assert.match(t, /^LKRun\/RunID {2}21\b/m)
assert.match(t, /^LKRun\/SearchRun {2}flat$/m)
assert.match(t, /^LKRun\/InputPath {2}\/N\/Projects\/jungwoo\/atomx_34Ar\/data$/m)
assert.match(t, /^atomx\/Mapping {2}none/m)
assert.match(t, /^ATNPFlatDriftElectronTask\/RequireMappedPad {2}false/m)
assert.match(t, /^LKRun\/Tag {2}drift/m)   // output: atomx_34Ar_0021.drift.root
assert.match(t, /^LKRun\/OutputPath {2}data_reco\b/m)   // the folder NewFile makes, whatever the template said
assert.equal((t.match(/OutputPath/g) || []).length, 1)
assert.equal(searchOf('/d/x.root'), null)
// Not searched (or a name LILAK cannot search): the task's InputFileName, one of it, the template's Name kept.
const f = tossText(tplN, { output: '/d/x_0006.flat.root', run: 6, label: 'L', project: 'p/x', search: false })
assert.match(f, /^ATNPFlatDriftElectronTask\/InputFileName {2}\/d\/x_0006\.flat\.root$/m)
assert.equal((f.match(/InputFileName/g) || []).length, 1)
assert.ok(!/SearchRun/.test(f) && /^LKRun\/Name {2}atomx\b/m.test(f) && /^LKRun\/RunID {2}6\b/m.test(f), f)
console.log('tosstext ok')

assert.equal(kindOf('jungwoo/atomx_12C'), 'atomx')
console.log('kind: ok')

import { withInput } from './tosstext.js'
const wi = withInput('LKRun/Name x\nLKRun/SearchRun mfm\n# LKRun/InputFile a\nlilak/add T\n', '/d/f.root')
assert.ok(wi.includes('LKRun/InputFile  /d/f.root') && wi.includes('# LKRun/SearchRun mfm') && wi.split('\n').filter((l) => l.startsWith('LKRun/InputFile')).length === 1, wi)
assert.equal(withInput('LKRun/Name x\nlilak/add T', '/f').split('\n')[1], 'LKRun/InputFile  /f')
console.log('input: ok')
