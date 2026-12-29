/**
 * A mapping's wires, and where its cards stand. Pure, no React (wiring.check.mjs).
 *
 * detector ─ slot of a merging board ─ pin of a ZAP board (its AsAd) ─ input of a CoBo:
 * a wire is kept on what it leaves (a detector's mg + slot, a board's to + port).
 */
export const ROW = 22                          // a board row, as lilak flow's (flowmap.css .av-tbl .av-row)
const PAD = 16, GAP = 10, CARD_W = 210, MIN_W = 120, LANE = 8, GAP_W = 64
const NEXT = { detector: 'merging', merging: 'zap', zap: 'cobo' }
export const uid = (k) => `${k}_${Math.random().toString(36).slice(2, 10)}`
export const num = (v, d = 0) => (v === '' || v == null || Number.isNaN(Number(v)) ? d : Number(v))
const by = (k) => (a, b) => num(a[k]) - num(b[k])
export const typeOfRec = (rec, name) => (rec.types || []).find((t) => t.name === name)
const slotsOf = (t) => String(t?.slots || '').split(',').map((s) => s.trim()).filter(Boolean)

export function portsOf(rec, b) {
  if (b.kind === 'merging') return slotsOf(typeOfRec(rec, b.type))
  if (b.kind === 'zap') return (rec.pins || []).filter((p) => p.type === b.type).map((p) => p.pin)
  return ['IN0', 'IN1', 'IN2', 'IN3']
}
export const find = (rec, id) => rec.detectors.find((d) => d.id === id) || rec.boards.find((b) => b.id === id)
export const kindOf = (x) => x?.kind || 'detector'
const wireOf = (x) => (kindOf(x) === 'detector' ? [x.mg, x.slot] : [x.to, x.port])
/** What is plugged into a board: { port: thing }. */
export function plugged(rec, b) {
  const out = {}
  for (const x of b.kind === 'merging' ? rec.detectors : rec.boards) { const [to, port] = wireOf(x); if (to === b.id && !(port in out)) out[port] = x }
  return out
}
/** X6 and QQQ5 share a ZAP board: two types go together when their ZAP is called the same. */
const zapOf = (rec, type) => typeOfRec(rec, type)?.zap || type
const fits = (rec, x, b) => NEXT[kindOf(x)] === b.kind
  && (b.kind === 'merging' ? x.type === b.type : b.kind === 'zap' ? zapOf(rec, x.type) === zapOf(rec, b.type) : true)

const edit = (rec, ids, fn) => {
  const on = new Set(ids), go = (list) => list.map((x) => (on.has(x.id) ? fn(x) : x))
  return { ...rec, detectors: go(rec.detectors), boards: go(rec.boards) }
}
export const patch = (rec, ids, change) => edit(rec, ids, (x) => ({ ...x, ...change }))
const joined = (x, b, port) => (kindOf(x) === 'detector' ? { ...x, mg: b.id, slot: port }
  // A CoBo's input is the AsAd it reads, as LILAK's editor has it; the number can still be changed after.
  : { ...x, to: b.id, port, ...(x.kind === 'zap' ? { asad: num(port.replace(/\D/g, '')) } : {}) })
const cut = (x) => { const { mg, slot, to, port, ...rest } = x; return rest }   // eslint-disable-line no-unused-vars
export const unwire = (rec, ids) => edit(rec, ids, cut)

/** The free ports of `b` from `port` on that the picked things would take, one each: [[thing, port]]. */
export function takes(rec, ids, b, port) {
  const things = ids.map((id) => find(rec, id)).filter(Boolean)
  if (!things.length || !b?.kind || !things.every((x) => fits(rec, x, b))) return []
  const all = portsOf(rec, b), busy = plugged(rec, b)
  if (busy[port] || b.off?.includes(port)) return []
  const free = all.slice(all.indexOf(port)).filter((p) => !busy[p] && !b.off?.includes(p))
  return things.slice(0, free.length).map((x, i) => [x, free[i]])
}
export function connect(rec, ids, b, port) {
  const got = new Map(takes(rec, ids, b, port).map(([x, p]) => [x.id, p]))
  return got.size ? edit(rec, [...got.keys()], (x) => joined(x, b, got.get(x.id))) : rec
}

export function addBoard(rec, kind, type) {
  const like = rec.boards.filter((b) => b.kind === kind && (kind === 'cobo' || b.type === type))
  const number = like.reduce((n, b) => Math.max(n, num(b.number)), -1) + 1
  const b = { id: uid(kind), kind, number, ...(kind === 'cobo' ? {} : { type }), ...(kind === 'zap' ? { asad: number } : {}) }
  return [{ ...rec, boards: [...rec.boards, b] }, b]
}
export function addDetectors(rec, type, count, like = {}) {
  const same = rec.detectors.filter((d) => num(d.group) === num(like.group) && num(d.ring_number, 1) === num(like.ring_number, 1) && (d.ring_type || 'Free') === (like.ring_type || 'Free'))
  const from = same.reduce((n, d) => Math.max(n, num(d.phi_number)), -1) + 1
  const made = Array.from({ length: count }, (_, i) => ({ id: uid('detector'), type, number: 0, group: num(like.group), gname: like.gname || '',
    ring_type: like.ring_type || 'Free', ring_number: num(like.ring_number, 1), dee: like.dee || 'E', phi_number: from + i, phi_center: 0, phi_half: '', det_r: 0, det_z: 0 }))
  return [{ ...rec, detectors: [...rec.detectors, ...made] }, made.map((d) => d.id)]
}

/** Detectors on faces (AToM-X): an X6 with its own `pos` and `rot`, a CsI `of` the X6 it stands behind,
 *  in `seat` 1 or 2. Where each comes to stand is build()'s. */
export const isFaced = (rec) => rec.detectors.some((d) => d.pos)
export const crystals = (rec, id) => rec.detectors.filter((d) => d.of === id).sort(by('seat'))
/** An X6's CsI, a CsI's X6. */
export const mates = (rec, d) => (d.of ? rec.detectors.filter((x) => x.id === d.of) : crystals(rec, d.id))
/** The free seats behind these X6 filled (`seat`: that one only), as the others of their face are. */
export function addCsi(rec, ids, seat) {
  const made = rec.detectors.filter((d) => ids.includes(d.id) && d.pos).flatMap((d) => {
    const full = crystals(rec, d.id).map((c) => num(c.seat)), gname = `${d.gname} CsI`
    const like = rec.detectors.find((c) => c.of && c.gname === gname)
    return [1, 2].filter((s) => (!seat || s === seat) && !full.includes(s)).map((s) => ({ id: uid('csi'), type: 'CsI', name: `${d.name}-${s}`, of: d.id, seat: s, number: 0,
      group: like ? like.group : Math.max(...rec.detectors.map((x) => num(x.group))) + 1, gname, ring_type: gname, ring_number: like ? like.ring_number : num(d.ring_number), dee: 'E', phi_number: 2 * num(d.phi_number) + s - 1 }))
  })
  if (!made.length) return rec
  // Back where they stood among the crystals, so taking one out and in again numbers the rest as before.
  const at = new Map(rec.detectors.map((d, i) => [d.id, i])), key = (c) => at.get(c.of) * 2 + num(c.seat)
  return { ...rec, detectors: [...rec.detectors.filter((d) => !d.of), ...[...rec.detectors.filter((d) => d.of), ...made].sort((a, b) => key(a) - key(b))] }
}
export function addOnFace(rec, type) {
  const top = Math.max(-1, ...rec.detectors.map((d) => num(d.group)))
  const d = { id: uid('detector'), type, name: `${type}_${rec.detectors.filter((x) => !x.of).length}`, number: 0, group: top + 1, gname: 'new', ring_type: 'new', ring_number: 0, dee: 'dE', phi_number: 0, pos: [0, 0, 0], rot: [0, 0, 0] }
  return [{ ...rec, detectors: [...rec.detectors, d] }, d.id]
}
/** These X6 moved `mm` outwards, each along its own normal (`stands`: build()'s, by id); their CsI go along. */
export const pushOut = (rec, ids, stands, mm) => edit(rec, ids, (d) => (d.pos && stands.get(d.id)?.n
  ? { ...d, pos: d.pos.map((v, i) => +(num(v) + mm * stands.get(d.id).n[i]).toFixed(4)) } : d))

export function drop(rec, some) {
  const ids = [...some, ...rec.detectors.filter((d) => d.of && some.includes(d.of)).map((d) => d.id)]   // an X6 takes its CsI along
  const gone = new Set(ids), left = (x) => !gone.has(x.id)
  const loose = (x) => (gone.has(wireOf(x)[0]) ? cut(x) : x)
  return { ...rec, detectors: rec.detectors.filter(left).map(loose), boards: rec.boards.filter(left).map(loose) }
}

/** Every loose end taken to the first free port that fits, a board added where there is none. */
export function autoWire(rec) {
  let r = rec
  for (const kind of ['detector', 'merging', 'zap']) {
    const list = kind === 'detector' ? r.detectors : r.boards.filter((b) => b.kind === kind).sort(by('number'))
    for (const { id } of list) {
      const x = find(r, id)
      if (r.boards.some((b) => b.id === wireOf(x)[0])) continue
      if (kind !== 'detector' && !Object.keys(plugged(r, x)).length) continue        // an empty board is left alone
      const free = (b) => portsOf(r, b).find((p) => takes(r, [id], b, p).length)
      let b = r.boards.filter((c) => fits(r, x, c) && free(c)).sort(by('number'))[0]
      if (!b) { [r, b] = addBoard(r, NEXT[kind], x.type); if (!free(b)) continue }
      r = connect(r, [id], b, free(b))
    }
  }
  return r
}
/** The picked detectors' `k` (number, phi_number) counted up from the first one's, round the ring if it has an end. */
export function countUp(rec, ids, k) {
  const list = rec.detectors.filter((d) => ids.includes(d.id)), from = num(list[0]?.[k])
  const cap = k === 'phi_number' ? num((rec.rings || []).find((r) => r.name === list[0]?.ring_type)?.capacity) : 0
  const at = new Map(list.map((d, i) => [d.id, cap > 0 ? (from + i) % cap : from + i]))
  return edit(rec, [...at.keys()], (d) => ({ ...d, [k]: at.get(d.id) }))
}

/** What a thing is wired to, both ways, an X6 and its CsI together: the ids to light. */
export function chain(rec, some) {
  const ids = [...some, ...rec.detectors.filter((d) => some.includes(d.id)).flatMap((d) => mates(rec, d).map((m) => m.id))]
  const out = new Set(ids), all = [...rec.detectors, ...rec.boards]
  for (let on = [...ids]; on.length;) on = on.map((id) => wireOf(find(rec, id) || {})[0]).filter((id) => id && !out.has(id) && out.add(id))
  for (let on = [...ids]; on.length;) on = all.filter((x) => on.includes(wireOf(x)[0]) && !out.has(x.id)).map((x) => { out.add(x.id); return x.id })
  return out
}

/** Four columns. A detector stands level with its slot, so its wire runs straight; each board level
 *  with the first thing plugged into it. What is wired to nothing comes last. `room`: the width there is. */
export function layout(rec, room = 0) {
  const w = room ? Math.floor(Math.min(CARD_W, Math.max(MIN_W, (room - 2 * PAD - 3 * GAP_W) / 4))) : CARD_W
  const col = { detector: 0, merging: 1, zap: 2, cobo: 3 }, y = [PAD, PAD, PAD, PAD], at = {}, cards = []
  const put = (x, top, ports = []) => {
    if (at[x.id]) return
    const c = col[kindOf(x)], h = ROW * (1 + ports.length)
    const card = { id: x.id, x: PAD + c * (w + GAP_W), y: top, w, h, rec: x, ports }
    at[x.id] = card; cards.push(card)
    y[c] = Math.max(y[c], top + h + GAP)
  }
  const into = (b) => { const p = plugged(rec, b); return portsOf(rec, b).map((k) => p[k]).filter(Boolean) }
  const board = (b, top) => {
    if (at[b.id]) return
    const c = col[b.kind], ports = portsOf(rec, b), t = Math.max(top, ...y.slice(0, c + 1))
    put(b, t, ports)
    const p = plugged(rec, b)
    if (b.kind === 'merging') ports.forEach((k, i) => p[k] && put(p[k], t + ROW * (1 + i)))
    else for (const x of into(b)) board(x, t)
    y[0] = Math.max(y[0], y[c])
  }
  for (const kind of ['cobo', 'zap', 'merging']) for (const b of rec.boards.filter((x) => x.kind === kind).sort(by('number'))) board(b, 0)
  let loose = y[0] + (cards.length ? ROW : 0)
  for (const d of rec.detectors) if (!at[d.id]) { put(d, loose); loose += ROW }
  const lines = [], lanes = {}
  for (const x of [...rec.detectors, ...rec.boards]) {
    const [to, port] = wireOf(x), a = at[x.id], b = at[to], i = b ? b.ports.indexOf(port) : -1
    if (!a || i < 0) continue
    const x0 = a.x + a.w, y0 = a.y + ROW / 2, y1 = b.y + ROW * (1.5 + i)
    const gx = y0 === y1 ? 0 : x0 + 8 + LANE * ((lanes[to] = (lanes[to] ?? -1) + 1) % 6)
    lines.push({ from: x.id, to, d: gx ? `M${x0},${y0}H${gx}V${y1}H${b.x}` : `M${x0},${y0}H${b.x}` })
  }
  return { cards, lines, w, width: 2 * PAD + 4 * w + 3 * GAP_W, height: Math.max(...y) + PAD }
}
