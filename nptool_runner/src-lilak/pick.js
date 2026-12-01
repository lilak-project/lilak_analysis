// Picking rows as a rack list does (racklist useSelection), for this service's own tabs: a click picks
// or unpicks a row, shift-click picks from the last one clicked; the menu's pick row acts on them.
// The kit's one selection (api.picked) holds them, so the menu counts them; each tab starts it empty.
let last = null
export function hitIn(api, ids, i, shift) {
  const from = shift && last != null && last < ids.length ? last : i
  const [lo, hi] = from <= i ? [from, i] : [i, from]
  const on = shift ? true : !api.picked.has(ids[i])
  api.setPicked((s) => {
    const n = new Set(s)
    ids.slice(lo, hi + 1).forEach((id) => (on ? n.add(id) : n.delete(id)))
    return n
  })
  if (!shift) last = i
}
export const startPick = (api) => { last = null; api.clearPicked?.() }
