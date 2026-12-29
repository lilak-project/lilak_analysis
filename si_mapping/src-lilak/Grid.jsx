/** A small sheet: a line a record, its cells typed in place (kept on Enter or on leaving the cell).
 *  cols: { k, label, w, type: 'number' | [choices] | undefined (text), get?: (row) => shown, not typed } */
import { useEffect, useState } from 'react'
import { tr } from 'lilak-ui/i18n.jsx'
import Select from 'lilak-ui/components/Select.jsx'
import { RackX } from 'racklist'

export function Cell({ value, type, onChange, label, placeholder }) {
  const [v, setV] = useState(value ?? '')
  useEffect(() => setV(value ?? ''), [value])
  if (Array.isArray(type)) {
    const known = type.includes(String(value ?? ''))
    return (
      <Select className="rl-in" aria-label={label} value={String(value ?? '')} onChange={(e) => onChange(e.target.value)}>
        {!known && <option value={String(value ?? '')}>{String(value ?? '') || placeholder || '—'}</option>}
        {type.map((o) => <option key={o} value={o}>{o}</option>)}
      </Select>
    )
  }
  const done = () => {
    const next = type === 'number' ? (String(v).trim() === '' ? '' : Number(v)) : v
    if (String(next) !== String(value ?? '')) onChange(next)
  }
  return <input className="rl-in" aria-label={label} placeholder={placeholder} type={type === 'number' ? 'number' : 'text'} step="any" value={v}
    onChange={(e) => setV(e.target.value)} onBlur={done}
    onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { e.stopPropagation(); setV(value ?? '') } }} />
}

export default function Grid({ rows, cols, idOf, picked, bad, onPick, onCell, onAdd, onDrop }) {
  return (
    <div className="si-grid-box">
      <table className="si-grid">
        <thead><tr><th>#</th>{cols.map((c) => <th key={c.k} style={{ minWidth: c.w }}>{c.label}</th>)}{onDrop && <th />}</tr></thead>
        <tbody>
          {rows.map((r, i) => {
            const id = idOf ? idOf(r) : i
            return (
              <tr key={id} className={`${picked?.has(id) ? 'on' : ''}${bad?.has(id) ? ' bad' : ''}`}>
                <td className="n">{onPick ? <button type="button" onClick={(e) => onPick(id, e)} title={tr('si_pick')}>{i}</button> : i + 1}</td>
                {cols.map((c) => <td key={c.k}>{c.get ? <span title={c.get(r)}>{c.get(r)}</span>
                  : <Cell value={r[c.k]} type={c.type} label={c.label} onChange={(v) => onCell(i, c.k, v, r)} />}</td>)}
                {onDrop && <td><RackX title={tr('si_drop')} onClick={() => onDrop(i, r)} /></td>}
              </tr>
            )
          })}
        </tbody>
      </table>
      {onAdd && <button type="button" className="rl-btn" onClick={onAdd}>+ {tr('si_add_line')}</button>}
    </div>
  )
}
