import { corridorStatus, fmtNum } from '../lib/format'
import type { Parameter } from '../types'
import Sparkline from './Sparkline'

const COLORS: Record<string, string> = {
  ok: '#45dfa4',
  warn: '#f5c76a',
  low: '#f5c76a',
  high: '#ff9391',
  unknown: '#87929a'
}

export default function ParameterTile({
  p,
  selected,
  onClick
}: {
  p: Parameter
  selected?: boolean
  onClick?: () => void
}) {
  const status = corridorStatus(p.last?.value, p.corridor_min, p.corridor_max, p.acceptable_min, p.acceptable_max)
  const corridor =
    p.corridor_min != null || p.corridor_max != null
      ? `Korridor ${fmtNum(p.corridor_min)}–${fmtNum(p.corridor_max)} ${p.unit}`
      : 'Kein Korridor gesetzt'
  return (
    <button type="button" className={'card param-tile' + (selected ? ' selected' : '')} onClick={onClick}>
      <div className="label">
        <span className={'dot ' + status} />
        {p.short} · {p.label}
        {p.last?.source === 'computed' ? (
          <span className="badge" style={{ marginLeft: 'auto', fontSize: 10, padding: '1px 7px' }}>
            berechnet
          </span>
        ) : p.last?.source === 'lab' ? (
          <span className="badge" style={{ marginLeft: 'auto', fontSize: 10, padding: '1px 7px' }}>
            Labor
          </span>
        ) : null}
      </div>
      <div className="value">
        {fmtNum(p.last?.value)}
        <span className="unit">{p.unit}</span>
      </div>
      <div className="corridor">{p.missing?.length ? `Fehlt: ${p.missing.join(', ')}` : corridor}</div>
      <Sparkline data={p.spark} color={COLORS[status]} />
    </button>
  )
}
