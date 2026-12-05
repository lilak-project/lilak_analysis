/**
 * The event viewer's pictures, one a dock panel: the pad plane seen from above (x vs z), from the
 * side (time bucket vs z) and one channel's buffers. Each draws on a canvas the size of its panel.
 */
import '../strings.js'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import uPlot from 'uplot'
import 'uplot/dist/uPlot.min.css'
import { tr } from 'lilak-ui/i18n.jsx'
import { useTheme } from '@neon/theme'
import { useEv, pickPad } from './store.js'

const css = (name, dflt) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || dflt

// A perceptual colour scale for values (viridis, five stops): data, not NEON's state colours.
const STOPS = [[68, 1, 84], [59, 82, 139], [33, 145, 140], [94, 201, 98], [253, 231, 37]]
export function colour(t) {
  t = Math.max(0, Math.min(1, t)) * (STOPS.length - 1)
  const i = Math.min(STOPS.length - 2, Math.floor(t)), f = t - i
  const c = STOPS[i].map((v, k) => Math.round(v + (STOPS[i + 1][k] - v) * f))
  return `rgb(${c[0]},${c[1]},${c[2]})`
}

/** A canvas filling its panel, drawn again when the panel or `deps` change. */
function useCanvas(draw, deps) {
  const box = useRef(null), cv = useRef(null)
  const [size, setSize] = useState([0, 0])
  useLayoutEffect(() => {
    const ro = new ResizeObserver(([e]) => setSize([Math.floor(e.contentRect.width), Math.floor(e.contentRect.height)]))
    ro.observe(box.current)
    return () => ro.disconnect()
  }, [])
  useEffect(() => {
    const c = cv.current
    if (!c || !size[0] || !size[1]) return
    const dpr = window.devicePixelRatio || 1
    c.width = size[0] * dpr; c.height = size[1] * dpr
    c.style.width = `${size[0]}px`; c.style.height = `${size[1]}px`
    const g = c.getContext('2d')
    g.setTransform(dpr, 0, 0, dpr, 0, 0)
    g.clearRect(0, 0, size[0], size[1])
    draw(g, size[0], size[1])
  }, [size, ...deps])   // eslint-disable-line react-hooks/exhaustive-deps
  return { box, cv }
}

const M = { l: 44, r: 12, t: 10, b: 30 }           // the plot's margins (axes and their numbers)

/** Axes for a plot area: numbers at a few round steps, the names at the ends. */
function axes(g, w, h, [a1, a2], [b1, b2], names) {
  g.strokeStyle = css('--neon-line', '#2a2a36'); g.fillStyle = css('--neon-dim', '#888'); g.lineWidth = 1
  g.font = '11px ' + css('--neon-mono', 'monospace')
  g.strokeRect(M.l + 0.5, M.t + 0.5, w - M.l - M.r, h - M.t - M.b)
  const ticks = (lo, hi) => { const s = Math.pow(10, Math.floor(Math.log10((hi - lo) / 4 || 1))); const st = [1, 2, 5, 10].map((k) => k * s).find((k) => (hi - lo) / k <= 6); const out = []; for (let v = Math.ceil(lo / st) * st; v <= hi; v += st) out.push(+v.toFixed(6)); return out }
  const X = (v) => M.l + (v - a1) / (a2 - a1) * (w - M.l - M.r), Y = (v) => h - M.b - (v - b1) / (b2 - b1) * (h - M.t - M.b)
  g.textAlign = 'center'; for (const v of ticks(Math.min(a1, a2), Math.max(a1, a2))) g.fillText(v, X(v), h - M.b + 13)
  g.textAlign = 'right'; for (const v of ticks(Math.min(b1, b2), Math.max(b1, b2))) g.fillText(v, M.l - 4, Y(v) + 4)
  g.textAlign = 'right'; g.fillText(names[0], w - M.r, h - 4)
  g.textAlign = 'left'; g.fillText(names[1], 2, M.t + 8)
  return { X, Y }
}

/** Which values a picture colours: this event's (or the summed ones), as [id, z, x, value, tb]. */
function valuesOf(s) {
  if (s.accumulate && s.acc) return Object.entries(s.acc).map(([id, a]) => [+id, a[0], a[1], s.value === 'sum' ? a[4] : a[2], null])
  return (s.ev?.pads || []).map((p) => [p[0], p[1], p[2], s.value === 'sum' ? p[5] : p[3], p[4]])
}

/** 1. The pad plane from above: x vs z, a pad its colour; a click picks the pad (its channel). */
export function PadPlaneXZ() {
  const s = useEv(), theme = useTheme()
  const gd = s.info?.grid
  const [tip, setTip] = useState('')
  const vals = valuesOf(s)
  const max = Math.max(1, ...vals.map((v) => v[3]))
  const { box, cv } = useCanvas((g, w, h) => {
    if (!gd) return
    const { X, Y } = axes(g, w, h, [gd.z1, gd.z2], [gd.x1, gd.x2], ['z (mm)', 'x (mm)'])
    const pw = Math.abs(X(gd.dz) - X(0)), ph = Math.abs(Y(gd.dx) - Y(0))
    g.fillStyle = css('--neon-field', '#111')
    g.fillRect(M.l + 1, M.t + 1, w - M.l - M.r - 2, h - M.t - M.b - 2)
    for (const [, z, x, v] of vals) { g.fillStyle = colour(v / max); g.fillRect(X(z - gd.dz / 2), Y(x + gd.dx / 2), pw + 0.5, ph + 0.5) }
    const p = vals.find((v) => v[0] === s.pad)
    if (p) { g.strokeStyle = css('--neon-accent', '#19f0ff'); g.lineWidth = 2; g.strokeRect(X(p[1] - gd.dz / 2) - 1, Y(p[2] + gd.dx / 2) - 1, pw + 2, ph + 2) }
  }, [s.ev, s.acc, s.accumulate, s.pad, s.value, gd, theme])
  const at = (e) => {
    const r = cv.current.getBoundingClientRect(), w = r.width, h = r.height
    const z = gd.z1 + (e.clientX - r.left - M.l) / (w - M.l - M.r) * (gd.z2 - gd.z1)
    const x = gd.x1 + (h - M.b - (e.clientY - r.top)) / (h - M.t - M.b) * (gd.x2 - gd.x1)
    const iz = Math.floor((z - gd.z1) / gd.dz), ix = Math.floor((x - gd.x1) / gd.dx)
    if (iz < 0 || iz >= gd.nz || ix < 0 || ix >= gd.nx) return null
    return { id: iz + ix * gd.nz, z, x }          // LKMicromegas: padID = iz + ix·nz
  }
  return (
    <div className="ev-fill" ref={box}>
      <canvas ref={cv} className="ev-canvas"
        onClick={(e) => { const p = gd && at(e); if (p) pickPad(p.id) }}
        onMouseMove={(e) => { const p = gd && at(e); const v = p && vals.find((q) => q[0] === p.id); setTip(p ? tr('ev_tip_pad', p.id, v ? v[3] : 0, v?.[4]) : '') }}
        onMouseLeave={() => setTip('')} />
      {tip ? <div className="ev-tip">{tip}</div> : null}
      <Scale max={max} label={s.accumulate ? tr('ev_scale_acc', s.value) : s.value} />
    </div>
  )
}

/** 2. The side view: time bucket (drift) vs z, a pad's peak its dot. */
export function SideYZ() {
  const s = useEv(), theme = useTheme()
  const gd = s.info?.grid
  const pads = s.ev?.pads || []
  const max = Math.max(1, ...pads.map((p) => p[3]))
  const { box, cv } = useCanvas((g, w, h) => {
    if (!gd) return
    const { X, Y } = axes(g, w, h, [gd.z1, gd.z2], [0, gd.ntb], ['z (mm)', 'tb'])
    for (const [id, z, , mx, tb] of pads) {
      g.fillStyle = colour(mx / max)
      g.fillRect(X(z) - 2, Y(tb) - 2, 4, 4)
      if (id === s.pad) { g.strokeStyle = css('--neon-accent', '#19f0ff'); g.lineWidth = 2; g.strokeRect(X(z) - 4, Y(tb) - 4, 8, 8) }
    }
  }, [s.ev, s.pad, gd, theme])
  return <div className="ev-fill" ref={box}><canvas ref={cv} className="ev-canvas" /></div>
}

/** 3. The picked pad's channel: raw and shaped buffers by time bucket, its MC hits marked. */
export function Channel() {
  const s = useEv(), theme = useTheme()
  const box = useRef(null), plot = useRef(null)
  const d = s.padData
  useEffect(() => {
    const el = box.current
    if (!el || !d?.raw) return undefined
    const tb = d.raw.map((_, i) => i)
    const series = [{}], data = [tb]
    if (s.layers.raw) { series.push({ label: 'raw', stroke: css('--neon-series-1', '#6ea8fe'), width: 1.5 }); data.push(d.raw) }
    if (s.layers.shaped && d.shaped?.length) { series.push({ label: 'shaped', stroke: css('--neon-series-2', '#f0a868'), width: 1.5 }); data.push(d.shaped) }
    const sims = s.layers.sim ? d.sim || [] : []
    const opts = {
      width: el.clientWidth, height: Math.max(80, el.clientHeight - 4), series, legend: { show: true },
      scales: { x: { time: false } },
      axes: [{ stroke: css('--neon-dim', '#888'), grid: { stroke: css('--neon-line', '#2a2a36') } },
        { stroke: css('--neon-dim', '#888'), grid: { stroke: css('--neon-line', '#2a2a36') } }],
      hooks: { draw: [(u) => {
        // MC hits: a line at its time bucket, the deposit beside it.
        const g = u.ctx
        g.save(); g.strokeStyle = css('--neon-alarm', '#ff2e97'); g.fillStyle = g.strokeStyle; g.lineWidth = 1; g.setLineDash([4, 3])
        g.font = `${11 * devicePixelRatio}px monospace`
        for (const [t, q, trk] of sims) {
          const x = u.valToPos(t, 'x', true)
          g.beginPath(); g.moveTo(x, u.bbox.top); g.lineTo(x, u.bbox.top + u.bbox.height); g.stroke()
          g.fillText(`MC ${trk} · ${(+q).toPrecision(3)}`, x + 4, u.bbox.top + 12 * devicePixelRatio)
        }
        g.restore()
      }] },
    }
    plot.current?.destroy()
    plot.current = new uPlot(opts, data, el)
    const ro = new ResizeObserver(() => plot.current?.setSize({ width: el.clientWidth, height: Math.max(80, el.clientHeight - 4) }))
    ro.observe(el)
    return () => { ro.disconnect(); plot.current?.destroy(); plot.current = null }
  }, [d, s.layers.raw, s.layers.shaped, s.layers.sim, theme])
  if (s.pad == null) return <div className="ev-empty">{tr('ev_pick_pad')}</div>
  if (d?.empty) return <div className="ev-empty">{tr('ev_pad_quiet', s.pad)}</div>
  if (d?.error) return <div className="ev-empty bad">{d.error}</div>
  return (
    <div className="ev-chan">
      <div className="ev-chan-head">{d ? tr('ev_chan_head', d.id, d.z, d.x, s.n) : tr('ev_loading')}</div>
      <div className="ev-fill" ref={box} />
    </div>
  )
}

/** The colour scale under a picture: 0 to the largest value shown. */
function Scale({ max, label }) {
  return (
    <div className="ev-scale" title={label}>
      <span>0</span><span className="ev-scale-bar" /><span>{Math.round(max)}</span><span className="ev-scale-l">{label}</span>
    </div>
  )
}

/** A picture not made yet: what it will be. */
export const Later = ({ what }) => <div className="ev-empty">{tr('ev_later', what)}</div>
