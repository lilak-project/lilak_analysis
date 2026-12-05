// data viewer: LILAK's drawings laid out and drawn as LKDataViewer / LKDrawing::Draw do.
// Run: node data_viewer/tests/drawings.check.mjs (no test framework: node's own test runner and assert).
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { membersOf, divisionOf, padOf, isGroup } from '../src-lilak/drawings.js'

const expect = (v) => ({ toEqual: (w) => assert.deepStrictEqual(v, w), toBe: (w) => assert.strictEqual(v, w) })

const h2 = (n) => ({ _typename: 'TH2D', fName: n })
const gr = (n, points = 3) => ({ _typename: 'TGraphErrors', fName: n, fNpoints: points })

describe('data viewer drawings', () => {
  it('schema 2: options beside the objects, first same dropped, later ones same, -> drawn last', () => {
    const d = { _typename: 'LKDrawing', arr: [h2('frame'), gr('a'), gr('empty', 0), { _typename: 'TObject' }, gr('b')],
      fDrawOptionArray: ['', 'same5->pz', 'p', '', 'drawx'], fGlobalOption: 'stats_corner:logy:gridx' }
    const { draws, pad } = padOf(d)
    expect(draws.map((x) => [x.obj.fName, x.opt])).toEqual([['frame', 'colz'], ['a', 'same5'], ['a', 'pz same']])
    expect(pad).toEqual(['logy', 'gridx'])
  })
  it('schema 3 entries; a graph first gets an axis', () => {
    const d = { _typename: 'LKDrawing', arr: [gr('g'), h2('h')], fEntries: [{ fDrawOption: 'p' }, { fDrawOption: '' }] }
    expect(padOf(d).draws.map((x) => x.opt)).toEqual(['ap', 'col same'])
  })
  it('groups and LILAK’s pad division', () => {
    const g = { _typename: 'LKDrawingGroup', fDivX: 0, fDivY: 0, arr: [{ _typename: 'LKDrawingGroup', arr: [] }, { _typename: 'LKDrawing' }] }
    expect(membersOf(g).length).toBe(2)
    expect(isGroup(membersOf(g)[0])).toBe(true)
    expect(divisionOf(g, 5)).toEqual([3, 2])
    expect(divisionOf({ fDivX: 3, fDivY: 2 }, 5)).toEqual([3, 2])
    expect(divisionOf({ fDivX: 1, fDivY: 1 }, 5)).toEqual([3, 2])   // too small for its drawings: LILAK's choice
    expect(divisionOf(null, 17)).toEqual([5, 4])
  })
})
