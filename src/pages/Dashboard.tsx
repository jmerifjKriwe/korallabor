import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAquarium } from '../App'
import { api } from '../api'
import type { Measurement, Overview } from '../types'
import ParameterTile from '../components/ParameterTile'
import CorridorChart from '../components/CorridorChart'
import { corridorStatus, fmtDate, fmtDateTime, fmtNum, fmtRelative } from '../lib/format'

export default function Dashboard() {
  const { selectedId } = useAquarium()
  const navigate = useNavigate()
  const [ov, setOv] = useState<Overview | null>(null)
  const [chartParam, setChartParam] = useState('kh')
  const [series, setSeries] = useState<Measurement[]>([])
  const [error, setError] = useState('')

  async function load() {
    if (!selectedId) return
    try {
      const data = await api.overview(selectedId)
      setOv(data)
      setError('')
    } catch (e: any) {
      setError(e.message)
    }
  }

  async function loadSeries() {
    if (!selectedId) return
    try {
      setSeries(await api.measurements(selectedId, { parameter: chartParam, days: 90 }))
    } catch (e: any) {
      setError(e.message)
    }
  }

  useEffect(() => { load() }, [selectedId])
  useEffect(() => { loadSeries() }, [selectedId, chartParam])

  async function applySuggestion(productId: number, daily_target_ml: number, pauseDays: number) {
    await api.applySuggestion(productId, { daily_target_ml, pauseDays })
    await load()
  }

  async function quickDose(productId: number, amount: number) {
    await api.addDosingEntry(productId, { amount_ml: amount })
    await load()
  }

  if (!ov) return <div className="muted">Lade Übersicht …</div>

  const chartMeta = ov.parameters.find((p) => p.key === chartParam)
  const lastMeasurement = ov.recent[0]

  return (
    <>
      {error && <div className="error-banner">{error}</div>}
      <div className="page-head">
        <div>
          <h1>Übersicht</h1>
          <div className="sub">
            {ov.aquarium.name} · {fmtNum(ov.aquarium.volume_liters, 0)} Liter
            {lastMeasurement && <> · letzte Messung {fmtRelative(lastMeasurement.measured_at)}</>}
          </div>
        </div>
      </div>

      <div className="grid grid-params" style={{ marginBottom: 16 }}>
        {ov.parameters.map((p) => (
          <ParameterTile key={p.key} p={p} selected={p.key === chartParam} onClick={() => setChartParam(p.key)} />
        ))}
      </div>

      <div className="grid-dash">
        <div className="stack">
          <div className="card">
            <h2>{chartMeta ? `${chartMeta.short} · ${chartMeta.label}` : chartParam} – Verlauf</h2>
            <div className="card-sub">letzte 90 Tage · Korridor grün hinterlegt</div>
            <CorridorChart
              data={series.map((m) => ({ measured_at: m.measured_at, value: m.value }))}
              min={chartMeta?.corridor_min ?? null}
              max={chartMeta?.corridor_max ?? null}
              unit={chartMeta?.unit ?? ''}
            />
          </div>

          <div className="card">
            <h2>Letzte Messungen</h2>
            <div className="card-sub">die zuletzt erfassten Werte</div>
            <table className="tbl">
              <thead>
                <tr><th>Parameter</th><th className="num">Wert</th><th>Status</th><th>Datum</th></tr>
              </thead>
              <tbody>
                {ov.recent.map((m) => {
                  const meta = ov.parameters.find((p) => p.key === m.parameter_key)
                  const st = corridorStatus(m.value, meta?.corridor_min ?? null, meta?.corridor_max ?? null)
                  return (
                    <tr key={m.id}>
                      <td>{meta ? `${meta.short} · ${meta.label}` : m.parameter_key}</td>
                      <td className="num">{fmtNum(m.value)} {meta?.unit}</td>
                      <td><span className={'dot ' + st} /> <span className="muted">{st === 'ok' ? 'im Korridor' : st === 'high' ? 'zu hoch' : st === 'low' ? 'zu niedrig' : '–'}</span></td>
                      <td className="muted">{fmtDateTime(m.measured_at)}</td>
                    </tr>
                  )
                })}
                {ov.recent.length === 0 && <tr><td colSpan={4} className="muted">Noch keine Messungen.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>

        <div className="stack">
          <div className="card">
            <div className="row">
              <h2>Vorschläge</h2>
              <span className="spacer" />
              <span className="badge info">{ov.suggestions.length}</span>
            </div>
            <div className="card-sub">abgeleitet aus der letzten Messung</div>
            {ov.suggestions.length === 0 && (
              <div className="callout ok">Alle Werte im Korridor – keine Anpassung nötig.</div>
            )}
            <div className="stack" style={{ gap: 10 }}>
              {ov.suggestions.map((s) => (
                <div key={s.productId + s.parameterKey} className={'callout ' + s.severity}>
                  <div style={{ fontWeight: 700, marginBottom: 4 }}>
                    {s.parameterLabel}: {s.severity === 'high' ? 'zu hoch' : 'zu niedrig'}
                  </div>
                  <div>{s.message}</div>
                  <div className="row" style={{ marginTop: 10 }}>
                    <button className="btn primary small" onClick={() => applySuggestion(s.productId, s.suggestedTarget, s.pauseDays)}>
                      Übernehmen
                    </button>
                    <button className="btn ghost small" onClick={() => navigate('/dosierung')}>Anpassen</button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="card">
            <h2>Dosierung heute</h2>
            <div className="card-sub">{fmtDate(new Date().toISOString())}</div>
            <div className="stack" style={{ gap: 12 }}>
              {ov.dosing.map((d) => {
                const pct = d.daily_target_ml > 0 ? Math.min(100, (d.todayMl / d.daily_target_ml) * 100) : 0
                return (
                  <div key={d.id}>
                    <div className="row" style={{ justifyContent: 'space-between' }}>
                      <span style={{ fontWeight: 600, fontSize: 13 }}>{d.name}</span>
                      <span className="muted mono" style={{ fontSize: 12 }}>
                        {fmtNum(d.todayMl, 1)} / {fmtNum(d.daily_target_ml, 1)} ml
                      </span>
                    </div>
                    <div className="progress" style={{ margin: '6px 0' }}><span style={{ width: pct + '%' }} /></div>
                    <div className="row">
                      {d.paused_until && d.paused_until >= ov.today && <span className="badge low">pausiert bis {fmtDate(d.paused_until)}</span>}
                      <span className="spacer" />
                      <button className="btn small" onClick={() => quickDose(d.id, d.daily_target_ml || 1)}>+ Dosis</button>
                    </div>
                  </div>
                )
              })}
              {ov.dosing.length === 0 && <div className="empty">Noch keine Dosierkomponenten.</div>}
            </div>
          </div>
        </div>
      </div>
    </>
  )
}