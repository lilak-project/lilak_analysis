/**
 * LILAK's drawings (LKDrawingGroup, LKDrawing) as LKDataViewer shows them, read by JSROOT from the file.
 * A group holds groups (tabs, sub-tabs) or drawings (the pads of one canvas, fDivX × fDivY); a drawing
 * is objects drawn one over the other, each with its option. Both layouts LILAK has written are read:
 * schema 2 (the objects in the array, fDrawOptionArray beside them) and 3 (fEntries: fObject, fDrawOption).
 * What LKDrawing::Draw does to the options is done here too, so the pads come out as in LILAK.
 */

export const isGroup = (o) => /^LKDrawingGroup/.test(o?._typename || '')
export const isDrawing = (o) => /^LKDrawing$/.test(o?._typename || '')

/** A group's members: groups, or drawings. */
export function membersOf(g) {
  const v3 = g?.fEntries?.arr
  return (v3 && v3.length ? v3 : g?.arr || []).filter((x) => isGroup(x) || isDrawing(x))
}

// LKDrawingGroup::ConfigureCanvas, the default (not wide or vertical) table.
const TABLE = [[1, 1, 1], [2, 2, 1], [4, 2, 2], [6, 3, 2], [8, 4, 2], [9, 3, 3], [12, 4, 3], [16, 4, 4], [20, 5, 4],
  [25, 6, 4], [30, 6, 5], [35, 7, 5], [36, 6, 6], [40, 8, 5], [42, 7, 6], [48, 8, 6], [63, 9, 7], [80, 10, 8],
  [90, 10, 9], [100, 10, 10], [120, 12, 10]]
/** [columns, rows]: the group's own, or LILAK's choice for that many drawings. */
export function divisionOf(g, n) {
  const x = g?.fDivX || 0, y = g?.fDivY || 0
  if (x > 0 && y > 0 && x * y >= n) return [x, y]
  const t = TABLE.find(([m]) => n <= m) || [n, Math.ceil(Math.sqrt(n)), Math.ceil(n / Math.ceil(Math.sqrt(n)))]
  return [t[1], t[2]]
}

const has = (global, word) => new RegExp(`(^|:)${word}(=|:|$)`).test(global || '')

/**
 * What to draw on one pad, in order: [{ obj, opt }], then the after-draws (the part after `->`, drawn
 * last, last first), with the pad's log/grid from the drawing's global option.
 * Mirrors LKDrawing::Draw: the first one's `same` dropped, every later one `same`; `drawx…` skipped,
 * `legendx` dropped; empty graphs, cuts and bare TObjects skipped; a TH2 with no option `colz` (the
 * main one) or `col`; a TH3 `box2`; a graph first without `a` gets one (LILAK makes a frame for it).
 */
export function padOf(d) {
  const objs = d?.arr || []
  const v3 = d?.fEntries || []
  const opt0 = (i) => String(v3[i]?.fDrawOption ?? d?.fDrawOptionArray?.[i] ?? '')
  const out = [], after = []
  let first = true
  objs.forEach((obj, i) => {
    const t = obj?._typename || ''
    if (!t || t === 'TObject' || /^TCut/.test(t)) return
    if (/^TGraph/.test(t) && !(obj.fNpoints > 0)) return
    let opt = opt0(i)
    if (/^drawx/.test(opt)) return
    opt = opt.replace('legendx', '')
    if (/^(TH1|TH2|TH3|TGraph)/.test(t)) {
      const k = opt.indexOf('->')
      if (k > 0) { const more = opt.slice(k + 2); opt = opt.slice(0, k); if (more) after.push({ obj, opt: `${more} same` }) }
    }
    if (!opt.trim()) {
      if (/^TH2/.test(t)) opt = first ? 'colz' : 'col'
      if (/^TH3/.test(t)) opt = 'box2'
    }
    if (first) {
      opt = opt.replace('same', '')
      if (/^TGraph/.test(t) && !/a/i.test(opt)) opt = `a${opt || 'p'}`
    } else if (!opt.includes('same')) opt = `${opt} same`
    out.push({ obj, opt: opt.trim() })
    first = false
  })
  const g = d?.fGlobalOption || ''
  const pad = ['logx', 'logy', 'logz', 'gridx', 'gridy'].filter((w) => has(g, w))
  return { draws: [...out, ...after.reverse()], pad }
}
