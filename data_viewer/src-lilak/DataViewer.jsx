/**
 * data viewer (NEON): a .root picked, then seen one of two ways — ROOT (its keys, drawn by JSROOT in
 * panels the person arranges; LILAK's drawings; a tree's variables put together in 1D and 2D) or
 * Event (a LILAK output an event at a time: pads, their channels). The file and the mode ride in the
 * address (?f=, ?m=), so a reload or a link comes back to them. Older addresses still open:
 * ?ev=<file> (Event) and ?file=<file> (ROOT). Another service on the portal opens a file here with
 * `#open=<mode>[@<template>]:<file>` (racklist openInService; lilak flow's Output File view).
 */
import './strings.js'
import { useEffect, useState } from 'react'
import { Screen, Brand, Spacer, Command, FileDialog } from '@neon/index'
import { PORTAL_BASE, authHeaders } from 'racklist/portal.js'
import { tr } from 'lilak-ui/i18n.jsx'
import EventViewer from './ev/EventViewer.jsx'
import RootMode from './root/RootMode.jsx'

const MODES = ['root', 'event']

/** The FileDialog's calls, with the portal's token (Recent and Favorites are the person's own). */
async function request(url, init) {
  const r = await fetch(url, { ...init, headers: { ...authHeaders(), ...(init?.body ? { 'Content-Type': 'application/json' } : {}) } })
  const body = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(body.detail || `${r.status}`)
  return body
}

/** `#open=<mode>:<file>`, taken once (the address then carries ?f=&m= as usual). */
function takeOpen() {
  const m = /^#open=(.*)$/.exec(window.location.hash)
  if (!m) return null
  const [, mode, tpl = '', path] = /^(root|event)(?:@([a-z0-9_-]+))?:(.+)$/.exec(decodeURIComponent(m[1])) || []
  history.replaceState(null, '', window.location.pathname + window.location.search)
  return path ? { path, mode, tpl } : null
}

function fromAddress() {
  const asked = takeOpen()
  if (asked) { toAddress(asked.path, asked.mode, asked.tpl); return asked }
  const q = new URLSearchParams(window.location.search)
  if (q.get('f')) return { path: q.get('f'), mode: MODES.includes(q.get('m')) ? q.get('m') : 'root', tpl: q.get('t') || '' }
  if (q.get('ev')) return { path: q.get('ev'), mode: 'event' }
  if (q.get('file')) return { path: q.get('file'), mode: 'root' }
  return { path: '', mode: 'root' }
}

function toAddress(path, mode, tpl = '') {
  const q = new URLSearchParams(window.location.search)
  for (const k of ['ev', 'file', 't']) q.delete(k)
  q.set('f', path); q.set('m', mode)
  if (tpl) q.set('t', tpl)
  window.history.replaceState(null, '', `${window.location.pathname}?${q}`)
}

export default function DataViewer() {
  const [{ path, mode, tpl = '' }, setAt] = useState(fromAddress)
  const [picking, setPicking] = useState(!path)
  const go = (p, m, t = tpl) => { toAddress(p, m, t); setAt({ path: p, mode: m, tpl: t }) }
  // Opened again from another service while already up: the portal changes only the hash.
  useEffect(() => {
    const on = () => { const a = takeOpen(); if (a) { go(a.path, a.mode, a.tpl); setPicking(false) } }
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])   // eslint-disable-line react-hooks/exhaustive-deps
  const pick = (p) => { if (p) { go(p, mode); setPicking(false) } }
  const head = (<>
    <Brand name="data viewer" />
    <Command small onRun={() => setPicking(true)}>{tr('dv_files')}</Command>
    <span className="ev-file" title={path}>{path.split('/').pop()}</span>
    <span className="dv-modes">
      {MODES.map((m) => <Command key={m} small on={mode === m} onRun={() => go(path, m)}>{tr(`dv_mode_${m}`)}</Command>)}
    </span>
  </>)
  if (picking || !path) {
    return (
      <Screen top={<><Brand name="data viewer" /><span className="ev-file">{tr('dv_pick_title')}</span><Spacer /></>}>
        {/* NEON's one file window (neon_ui FileDialog; server lilak_daq.files): folders, Recent,
            Favorites, a name or run search. A .root is what opens; the rest is shown faint. */}
        <FileDialog mode="file" api={`${PORTAL_BASE}/api/files`} request={request}
          start={path ? path.replace(/\/[^/]+$/, '') : undefined}
          dim={(e) => !e.isDirectory && !/\.root$/i.test(e.name)}
          onConfirm={([p]) => pick(p)} onClose={() => { if (path) setPicking(false) }} />
      </Screen>
    )
  }
  return mode === 'event' ? <EventViewer key={`${path}|${tpl}`} path={path} tpl={tpl} head={head} /> : <RootMode key={path} path={path} head={head} />
}
