// node src-lilak/wiring.check.mjs
import assert from 'node:assert'
import { addCsi, addDetectors, autoWire, addBoard, chain, crystals, pushOut, connect, countUp, drop, layout, plugged, takes, unwire } from './wiring.js'

const pins = (type, n) => Array.from({ length: n }, (_, i) => ({ type, pin: `PIN${i + 1}` }))
let r = { detectors: [], boards: [], rings: [{ name: 'Ring-12', capacity: 12 }],
  types: [{ name: 'X6', zap: 'A', slots: 'A,B,C,D' }, { name: 'QQQ5', zap: 'A', slots: 'A,B' }, { name: 'BB10', zap: 'B', slots: 'A,B,C,D' }],
  pins: [...pins('X6', 3), ...pins('QQQ5', 3), ...pins('BB10', 3)] }
let ids
;[r, ids] = addDetectors(r, 'X6', 6, { ring_type: 'Ring-12' })
;[r] = addDetectors(r, 'QQQ5', 2)
;[r] = addDetectors(r, 'BB10', 1)
r = autoWire(r)
const of = (k, t) => r.boards.filter((b) => b.kind === k && (!t || b.type === t))
assert.deepEqual([of('merging', 'X6').length, of('merging', 'QQQ5').length, of('merging', 'BB10').length], [2, 1, 1])
assert.equal(of('zap').length, 2)                       // X6 and QQQ5 share one, BB10 has its own
assert.equal(of('cobo').length, 1)
assert.deepEqual(of('zap').map((b) => b.asad), [0, 1])  // an AsAd is the CoBo input it is on
assert.equal(autoWire(r).boards.length, r.boards.length)
assert.equal(chain(r, [ids[0]]).size, 4)

// Detectors level with their slots: the first wires run straight, nothing stands on anything.
const { cards, lines } = layout(r, 1000)
assert.equal(cards.length, r.detectors.length + r.boards.length)
assert.equal(lines.length, cards.length - 1)
assert.ok(lines.filter((l) => l.from.startsWith('detector')).every((l) => !l.d.includes('V')))
for (const a of cards) for (const b of cards) if (a !== b && a.x === b.x) assert.ok(a.y + a.h <= b.y || b.y + b.h <= a.y, `${a.id} ${b.id}`)

// A taken port is not given away; several go to the free ones from there on; a type stays with its own.
const m = of('merging', 'X6')[0], m2 = of('merging', 'X6')[1]
assert.equal(takes(r, [ids[5]], m, 'A').length, 0)
r = unwire(r, ids.slice(0, 3))
assert.deepEqual(takes(r, ids.slice(0, 3), m, 'B').map(([, p]) => p), ['B', 'C'])
assert.equal(takes(r, [r.detectors[6].id], m, 'A').length, 0)
r = connect(r, [ids[0]], m, 'B')
assert.equal(plugged(r, m).B.id, ids[0])
assert.deepEqual(countUp({ ...r, detectors: r.detectors.map((d) => (d.id === ids[0] ? { ...d, phi_number: 10 } : d)) }, ids.slice(0, 4), 'phi_number').detectors.slice(0, 4).map((d) => d.phi_number), [10, 11, 0, 1])
r = drop(r, [m2.id])
assert.ok(r.detectors.every((d) => d.mg !== m2.id))
;[r] = addBoard(r, 'merging', 'X6')
assert.equal(r.boards.at(-1).number, 1)

// On faces: two CsI matched to each X6, lit with it, dropped with it, and put back in the same order.
let f = { ...r, boards: [], detectors: [0, 1].map((i) => ({ id: `x${i}`, type: 'X6', name: `side_${i}`, group: 0, gname: 'side', phi_number: i, pos: [145, 0, 45 * i], rot: [0, 90, 0] })) }
f = addCsi(f, ['x0', 'x1'])
assert.deepEqual(f.detectors.map((d) => d.name), ['side_0', 'side_1', 'side_0-1', 'side_0-2', 'side_1-1', 'side_1-2'])
assert.equal(new Set(f.detectors.slice(2).map((d) => d.group)).size, 1)
assert.equal(addCsi(f, ['x0']), f)
const c1 = crystals(f, 'x0')[0].id
assert.deepEqual([...chain(f, [c1])].sort(), [c1, 'x0'].sort())
assert.equal(chain(f, ['x0']).size, 3)
assert.deepEqual(addCsi(drop(f, [c1]), ['x0'], 1).detectors.map((d) => d.name), f.detectors.map((d) => d.name))
assert.deepEqual(drop(f, ['x0']).detectors.map((d) => d.name), ['side_1', 'side_1-1', 'side_1-2'])
assert.deepEqual(pushOut(f, ['x0', c1], new Map([['x0', { n: [1, 0, 0] }], [c1, { n: [1, 0, 0] }]]), 10.39).detectors[0].pos, [155.39, 0, 0])
console.log('ok')
