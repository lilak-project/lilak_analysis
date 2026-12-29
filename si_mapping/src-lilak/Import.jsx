/** Mappings brought in: from a folder of this computer, or one under the server's $LILAK_PATH. */
import './strings.js'
import { useEffect, useState } from 'react'
import { tr } from 'lilak-ui/i18n.jsx'
import { boardTab, found, make } from './api.js'

export default function Import({ api }) {
  const [list, setList] = useState(null)
  const [busy, setBusy] = useState('')
  useEffect(() => { found().then(setList, (e) => setList({ dirs: [], err: e.message })) }, [])
  async function take(key, body) {
    setBusy(key)
    try {
      const m = await make(body)
      await api.reload()
      api.openTab(boardTab(m))
      api.setNote(tr(m.placed ? 'si_imported_placed' : 'si_imported', m.name))
    } catch (e) { api.setNote(e.message) } finally { setBusy('') }
  }
  async function pick(e) {
    // Only the folder's own files: a mapping lies flat.
    const files = [...e.target.files].filter((f) => f.webkitRelativePath.split('/').length === 2 && (/\.(conf|par)$/.test(f.name) || f.name === 'detector_mapping.txt'))
    const name = e.target.files[0]?.webkitRelativePath.split('/')[0]
    e.target.value = ''
    if (!files.some((f) => f.name.endsWith('.conf'))) { api.setNote(tr('si_no_conf')); return }
    take('up', { name, files: Object.fromEntries(await Promise.all(files.map(async (f) => [f.name, await f.text()]))) })
  }
  async function pickDetector(e) {
    const f = e.target.files[0]
    e.target.value = ''
    if (f) take('det', { name: f.name, detector: await f.text() })
  }
  const have = new Set((api.doc?.mappings || []).map((m) => m.origin))
  return (
    <div className="si-import">
      <label className={`rl-btn${busy ? ' off' : ''}`}>{tr('si_import_folder')}
        <input type="file" webkitdirectory="" hidden disabled={!!busy} onChange={pick} /></label>
      <p className="rl-hint">{tr('si_import_hint')}</p>
      <label className={`rl-btn${busy ? ' off' : ''}`}>{tr('si_import_det')}
        <input type="file" accept=".detector" hidden disabled={!!busy} onChange={pickDetector} /></label>
      <p className="rl-hint">{tr('si_import_det_hint')}</p>
      <h4>{tr('si_import_lilak')} {list?.root && <span className="rl-hint rl-mono">{list.root}</span>}</h4>
      {!list && <p className="rl-hint">{tr('si_loading')}</p>}
      {list && !list.dirs.length && <p className="rl-hint">{list.err || tr('si_import_none')}</p>}
      {list?.dirs.map((d) => (
        <div key={d} className="si-dir">
          <button type="button" className="rl-btn" disabled={!!busy} onClick={() => take(d, { dir: d })}>{tr(busy === d ? 'si_loading' : 'si_import_take')}</button>
          <span className="rl-mono">{d}</span>
          {have.has(d) && <span className="rl-hint">{tr('si_import_have')}</span>}
        </div>
      ))}
    </div>
  )
}
