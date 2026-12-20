import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAquarium } from '../App'
import { api } from '../api'
import CorridorChart from '../components/CorridorChart'
import ParameterModal from '../components/ParameterModal'
import ParameterTile from '../components/ParameterTile'
import { isCorrected, shownValue } from '../lib/display'
import {
  corridorStatus,
  fmtDate,
  fmtDateTime,
  fmtDaysUntil,
  fmtNum,
  fmtPause,
  fmtRelative,
  statusLabel
} from '../lib/format'
import { GROUP_ORDER, groupParams } from '../lib/groups'
import { cssVar } from '../lib/theme'
import { rhythmLabel } from '../lib/todos'
import type { Measurement, Overview, Parameter, Todo } from '../types'

export default function Dashboard() {
  const { selectedId, refreshTodos, calibrated } = useAquarium()
  const navigate = useNavigate()
  const [ov, setOv] = useState<Overview | null>(null)
  const [chartParam, setChartParam] = useState('kh')
  const [detailKey, setDetailKey] = useState<string | null>(null)
  const [series, setSeries] = useState<Measurement[]>([])
  const [todos, setTodos] = useState<Todo[]>([])
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    if (!selectedId) return
    try {
      const data = await api.overview(selectedId, calibrated)
      setOv(data)
      setError('')
    } catch (e: any) {
      setError(e.message)
    }
  }, [selectedId, calibrated])

  const loadSeries = useCallback(async () => {
    if (!selectedId) return
    try {
      setSeries(await api.measurements(selectedId, { parameter: chartParam, days: 90 }))
    } catch (e: any) {
      setError(e.message)
    }
  }, [selectedId, chartParam])

  const loadTodos = useCallback(async () => {
    if (!selectedId) return
    try {
      setTodos(await api.todos(selectedId))
    } catch {
      // Die Karte ist optional - ein Fehler hier soll die Übersicht nicht stören.
    }
  }, [selectedId])

  async function completeTodo(t: Todo) {
    await api.completeTodo(t.id)
    await loadTodos()
    await refreshTodos()
  }

  useEffect(() => {
    load()
  }, [load])
  useEffect(() => {
    loadSeries()
  }, [loadSeries])
  useEffect(() => {
    loadTodos()
  }, [loadTodos])

  async function applySuggestion(productId: number, daily_target_ml: number, pauseDays: number) {
    await api.applySuggestion(productId, { daily_target_ml, pauseDays })
    await load()
  }

  async function quickDose(productId: number, amount: number) {
    await api.addDosingEntry(productId, { amount_ml: amount })
    await load()
  }

  if (!ov) return <div className="muted">Lade Übersicht …</div>

  const grouped = groupParams(ov.parameters)
  const visible = (p: Parameter) =>
    p.group_name === 'rel'
      ? !!(p.last || p.missing?.length)
      : !!(p.last || p.corridor_min != null || p.corridor_max != null)

  const chartMeta = ov.parameters.find((p) => p.key === chartParam)
  const detailParam = ov.parameters.find((p) => p.key === detailKey)
  const metaByKey = Object.fromEntries(ov.parameters.map((p) => [p.key, p]))
  const outside = ov.parameters.filter((p) => {
    const s = corridorStatus(p.last?.value, p.corridor_min, p.corridor_max, p.acceptable_min, p.acceptable_max)
    return s === 'high' || s === 'low' || s === 'warn'
  }).length
  const measuredCount = ov.parameters.filter((p) => p.last).length
  const todoOpen = todos.filter((t) => t.status !== 'pending').length
  const todoOverdue = todos.filter((t) => t.status === 'overdue').length
  const shownTodos = [
    ...todos.filter((t) => t.status !== 'pending'),
    ...todos.filter((t) => t.status === 'pending')
  ].slice(0, 3)

  return (
    <>
      {error && <div className="error-banner">{error}</div>}

      <div className="page-head">
        <div>
          <h1>Übersicht</h1>
          <div className="sub">
            {ov.aquarium.name} · {fmtNum(ov.aquarium.volume_liters, 0)} Liter
            {ov.aquarium.salt_name && (
              <>
                {' '}
                · Salz: {ov.aquarium.salt_brand} {ov.aquarium.salt_name}
              </>
            )}
            {ov.recent[0] && <> · letzte Messung {fmtRelative(ov.recent[0].measured_at)}</>}
          </div>
        </div>
        <div className="row">
          <span className="badge ok">{measuredCount} Parameter mit Wert</span>
          <span className={'badge ' + (outside > 0 ? 'high' : 'ok')}>
            {outside > 0 ? `${outside} außerhalb des Korridors` : 'alles im Korridor'}
          </span>
        </div>
      </div>

      {ov.reminder.due && (
        <div className="callout low" style={{ marginBottom: 16, display: 'flex', alignItems: 'center', gap: 12 }}>
          <span>Messung fällig – das Erinnerungsintervall ({ov.reminder.days} Tage) ist erreicht.</span>
          <button type="button" className="btn small" onClick={() => navigate('/messung/neu')}>
            Jetzt messen
          </button>
        </div>
      )}

      {GROUP_ORDER.map((g) => {
        const list = (grouped[g.id] || []).filter(visible)
        if (list.length === 0) return null
        return (
          <section key={g.id} style={{ marginBottom: 16 }}>
            <h2 className="group-head">{g.label}</h2>
            <div className="grid grid-params">
              {list.map((p) => (
                <ParameterTile
                  key={p.key}
                  p={p}
                  selected={p.key === chartParam}
                  onClick={() => {
                    setDetailKey(p.key)
                    if (p.group_name !== 'rel') setChartParam(p.key)
                  }}
                />
              ))}
            </div>
          </section>
        )
      })}

      <div className="grid-dash">
        <div className="stack">
          <div className="card">
            <div className="row">
              <div>
                <h2>{chartMeta ? `${chartMeta.short} · ${chartMeta.label}` : chartParam} – Verlauf</h2>
                <div className="card-sub">
                  letzte 90 Tage · grün = Korridor, gelb = akzeptabler Bereich
                  {chartMeta?.optimal != null ? ', gestrichelt = Optimalwert' : ''}
                </div>
              </div>
              <span className="spacer" />
              <button type="button" className="btn small ghost" onClick={() => navigate('/messungen')}>
                Alle Messungen
              </button>
            </div>
            <CorridorChart
              data={[...series]
                .reverse()
                .map((m) => ({ measured_at: m.measured_at, value: shownValue(m, calibrated) }))}
              min={chartMeta?.corridor_min ?? null}
              max={chartMeta?.corridor_max ?? null}
              acceptMin={chartMeta?.acceptable_min ?? null}
              acceptMax={chartMeta?.acceptable_max ?? null}
              optimal={chartMeta?.optimal ?? null}
              unit={chartMeta?.unit ?? ''}
            />
          </div>

          <div className="card">
            <h2>Letzte Messungen</h2>
            <div className="card-sub">die zuletzt erfassten Werte</div>
            <div className="table-scroll">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Parameter</th>
                    <th className="num">Wert</th>
                    <th>Status</th>
                    <th>Quelle</th>
                    <th>Datum</th>
                  </tr>
                </thead>
                <tbody>
                  {ov.recent.map((m) => {
                    const meta = metaByKey[m.parameter_key]
                    const shown = shownValue(m, calibrated)
                    const st = corridorStatus(
                      shown,
                      meta?.corridor_min,
                      meta?.corridor_max,
                      meta?.acceptable_min,
                      meta?.acceptable_max
                    )
                    return (
                      <tr key={m.id}>
                        <td>{meta ? `${meta.short} · ${meta.label}` : m.parameter_key}</td>
                        <td className="num">
                          {fmtNum(shown)} {meta?.unit}
                          {calibrated && isCorrected(m) && (
                            <span className="badge info" style={{ marginLeft: 6 }}>
                              kalibriert
                            </span>
                          )}
                        </td>
                        <td>
                          <span className={'dot ' + st} /> <span className="muted">{statusLabel[st]}</span>
                        </td>
                        <td>
                          {m.source === 'lab' ? (
                            <span className="badge info">Labor{m.reference ? ` · ${m.reference}` : ''}</span>
                          ) : (
                            <span className="muted">manuell</span>
                          )}
                        </td>
                        <td className="muted">{fmtDateTime(m.measured_at)}</td>
                      </tr>
                    )
                  })}
                  {ov.recent.length === 0 && (
                    <tr>
                      <td colSpan={5} className="muted">
                        Noch keine Messungen.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        <div className="stack">
          <div className="card">
            <div className="row">
              <h2>Aufgaben</h2>
              <span className="spacer" />
              {todoOpen > 0 && <span className={'badge ' + (todoOverdue > 0 ? 'high' : 'low')}>{todoOpen} fällig</span>}
            </div>
            <div className="card-sub">was am Riff ansteht</div>
            <div className="stack" style={{ gap: 10 }}>
              {shownTodos.map((t) => (
                <div key={t.id} className="row" style={{ flexWrap: 'nowrap', gap: 10 }}>
                  <span
                    className={'dot ' + (t.status === 'due' ? 'low' : t.status === 'overdue' ? 'high' : 'unknown')}
                  />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 600, fontSize: 13 }}>{t.title}</div>
                    <div
                      style={{
                        fontSize: 12,
                        color:
                          t.status === 'overdue' ? 'var(--danger)' : t.status === 'due' ? 'var(--warn)' : 'var(--muted)'
                      }}
                    >
                      {rhythmLabel[t.rhythm]} · {fmtDaysUntil(t.days_until)}
                    </div>
                  </div>
                  {t.status !== 'pending' && (
                    <button type="button" className="btn small" onClick={() => completeTodo(t)}>
                      Erledigt
                    </button>
                  )}
                </div>
              ))}
              {shownTodos.length === 0 && <div className="empty">Keine Aufgaben – alles erledigt.</div>}
            </div>
            <div style={{ marginTop: 12, paddingTop: 10, borderTop: '1px solid var(--border)' }}>
              <Link to="/aufgaben" style={{ fontSize: 13 }}>
                Alle Aufgaben →
              </Link>
            </div>
          </div>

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
                    <button
                      type="button"
                      className="btn primary small"
                      onClick={() => applySuggestion(s.productId, s.suggestedTarget, s.pauseDays)}
                    >
                      Übernehmen
                    </button>
                    <button type="button" className="btn ghost small" onClick={() => navigate('/dosierung')}>
                      Anpassen
                    </button>
                    <span className="muted" style={{ fontSize: 11 }}>
                      Messung {fmtRelative(s.measuredAt)}
                    </span>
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
                    <div className="progress" style={{ margin: '6px 0' }}>
                      <span style={{ width: pct + '%' }} />
                    </div>
                    <div className="row">
                      {d.pausedActive && <span className="badge low">pausiert bis {fmtPause(d.paused_until!)}</span>}
                      <span className="spacer" />
                      <button
                        type="button"
                        className="btn small"
                        onClick={() => quickDose(d.id, d.daily_target_ml || 1)}
                      >
                        + Dosis
                      </button>
                    </div>
                  </div>
                )
              })}
              {ov.dosing.length === 0 && <div className="empty">Noch keine Dosierkomponenten.</div>}
            </div>
          </div>

          <div className="card">
            <h2>Verbrauch (aus Dosierung)</h2>
            <div className="card-sub">
              Tageswirkung der aktiven Dosierung – bei stabilen Werten entspricht das dem Verbrauch des Beckens.
            </div>
            <div className="stack" style={{ gap: 6 }}>
              {ov.consumption.map((c) => {
                const spark = metaByKey[c.parameter_key]?.spark ?? []
                const a = spark[spark.length - 1]?.value
                const b = spark[spark.length - 2]?.value
                const trend = a == null || b == null ? '·' : a > b ? '↑' : a < b ? '↓' : '→'
                const trendColor =
                  trend === '↑' ? cssVar('--danger') : trend === '↓' ? cssVar('--warn') : cssVar('--success')
                return (
                  <div className="kv" key={c.parameter_key} title={c.products.join(', ')}>
                    <span className="k">
                      {c.short} · {c.label}
                    </span>
                    <span className="mono">
                      <span style={{ color: trendColor, marginRight: 6 }}>{trend}</span>+{fmtNum(c.perDay, 3)} {c.unit}
                      /Tag
                    </span>
                  </div>
                )
              })}
              {ov.consumption.length === 0 && (
                <div className="empty">Keine verknüpfte Dosierung – kein Verbrauch ableitbar.</div>
              )}
            </div>
          </div>
        </div>
      </div>

      {detailParam && selectedId && (
        <ParameterModal aquariumId={selectedId} parameter={detailParam} onClose={() => setDetailKey(null)} />
      )}
    </>
  )
}
