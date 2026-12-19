import { useEffect, useState } from 'react'
import { useAquarium } from '../App'
import { api } from '../api'
import type { Measurement, Parameter } from '../types'
import CorridorChart from '../components/CorridorChart'
import { corridorStatus, fmtDateTime, fmtNum, statusLabel } from '../lib/format'
import { GROUP_ORDER, groupParams } from '../lib/groups'

export default function Measurements() {
  const { selectedId } = useAquarium()
  const [params, setParams] = useState<Parameter[]>([])
  const [param, setParam] = useState('kh')
  const [days, setDays] = useState(30)
  const [source, setSource] = useState('')
  const [medium, setMedium] = useState<'tank' | 'osmosis'>('tank')
  const [rows, setRows] = useState<Measurement[]>([])
  const [error, setError] = useState('')

  useEffect(() => {
    if (!selectedId) return
    api.parameters(selectedId).then(setParams).catch((e) => setError(e.message))
  }, [selectedId])

  async function load() {
    if (!selectedId) return
    try {
      setRows(await api.measurements(selectedId, { parameter: param, days, source: source || undefined, medium }))
      setError('')
    } catch (e: any) {
      setError(e.message)
    }
  }

  useEffect(() => { load() }, [selectedId, param, days, source, medium])

  async function remove(id: number) {
    await api.deleteMeasurement(id)
    await load()
  }

  const meta = params.find((p) => p.key === param)
  const grouped = groupParams(params)

  return (
    <>
      {error && <div className="error-banner">{error}</div>}
      <div className="page-head">
        <div>
          <h1>Messungen</h1>
          <div className="sub">Verlauf je Parameter mit Korridor</div>
        </div>
        <a className="btn primary" href="/messung/neu">+ Messung erfassen</a>
      </div>

      <div className="row" style={{ marginBottom: 16 }}>
        <select className="input" style={{ maxWidth: 280 }} value={param} onChange={(e) => setParam(e.target.value)}>
          {GROUP_ORDER.map((g) => {
            const list = grouped[g.id]
            if (!list || list.length === 0) return null
            return (
              <optgroup key={g.id} label={g.label}>
                {list.map((p) => <option key={p.key} value={p.key}>{p.short} · {p.label}</option>)}
              </optgroup>
            )
          })}
        </select>
        <span className="spacer" />
        <div className="seg">
          {(['tank', 'osmosis'] as const).map((m) => (
            <button key={m} className={medium === m ? 'on' : ''} onClick={() => setMedium(m)}>
              {m === 'tank' ? 'Becken' : 'Osmose'}
            </button>
          ))}
        </div>
        <div className="seg">
          {['', 'manual', 'lab'].map((s) => (
            <button key={s} className={source === s ? 'on' : ''} onClick={() => setSource(s)}>
              {s === '' ? 'Alle' : s === 'manual' ? 'Manuell' : 'Labor'}
            </button>
          ))}
        </div>
        <div className="seg">
          {[7, 30, 90].map((d) => (
            <button key={d} className={days === d ? 'on' : ''} onClick={() => setDays(d)}>{d} Tage</button>
          ))}
        </div>
      </div>

      <div className="card" style={{ marginBottom: 16 }}>
        <h2>{meta ? `${meta.short} · ${meta.label}` : param} – {days} Tage</h2>
        <div className="card-sub">
          Korridor {fmtNum(meta?.corridor_min)}–{fmtNum(meta?.corridor_max)} {meta?.unit}
          {meta?.optimal != null && <> · Optimalwert {fmtNum(meta.optimal)}</>}
        </div>
        <CorridorChart
          data={[...rows].reverse().map((m) => ({ measured_at: m.measured_at, value: m.value }))}
          min={meta?.corridor_min ?? null}
          max={meta?.corridor_max ?? null}
          acceptMin={meta?.acceptable_min ?? null}
          acceptMax={meta?.acceptable_max ?? null}
          optimal={meta?.optimal ?? null}
          unit={meta?.unit ?? ''}
          height={320}
        />
      </div>

      <div className="card">
        <h2>Alle Messungen</h2>
        <div className="card-sub">{rows.length} Werte im Zeitraum</div>
        <table className="tbl">
          <thead>
            <tr><th>Datum</th><th className="num">Wert</th><th>Status</th><th>Quelle</th><th>Notiz</th><th /></tr>
          </thead>
          <tbody>
            {rows.map((m) => {
              const st = corridorStatus(m.value, meta?.corridor_min, meta?.corridor_max, meta?.acceptable_min, meta?.acceptable_max)
              return (
                <tr key={m.id}>
                  <td className="muted">{fmtDateTime(m.measured_at)}</td>
                  <td className="num">{fmtNum(m.value)} {meta?.unit}</td>
                  <td><span className={'dot ' + st} /> <span className="muted">{statusLabel[st]}</span></td>
                  <td>{m.source === 'lab' ? <span className="badge info">Labor{m.reference ? ` · ${m.reference}` : ''}</span> : <span className="muted">manuell</span>}</td>
                  <td className="muted">{m.note || '–'}</td>
                  <td className="num"><button className="btn ghost small danger" onClick={() => remove(m.id)}>Löschen</button></td>
                </tr>
              )
            })}
            {rows.length === 0 && <tr><td colSpan={6} className="muted">Keine Messungen im Zeitraum.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  )
}