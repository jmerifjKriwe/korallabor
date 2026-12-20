import { useCallback, useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useAquarium } from '../App'
import { api } from '../api'
import AmmoniaCalculator from '../components/AmmoniaCalculator'
import CorridorChart from '../components/CorridorChart'
import { isCorrected, shownValue } from '../lib/display'
import { corridorStatus, fmtDate, fmtDateTime, fmtNum, statusLabel } from '../lib/format'
import { GROUP_ORDER, groupParams } from '../lib/groups'
import type { Measurement, Parameter } from '../types'

export default function Measurements() {
  const { selectedId, calibrated } = useAquarium()
  const navigate = useNavigate()
  const location = useLocation()
  const calcDraft = (
    location.state as { calculatorDraft?: { values: Record<string, string>; at?: string; note?: string } } | null
  )?.calculatorDraft
  const [params, setParams] = useState<Parameter[]>([])
  const [param, setParam] = useState('kh')
  const [days, setDays] = useState(30)
  const [source, setSource] = useState('')
  const [medium, setMedium] = useState<'tank' | 'osmosis'>('tank')
  const [view, setView] = useState<'chart' | 'day'>('chart')
  const [rows, setRows] = useState<Measurement[]>([])
  const [dayRows, setDayRows] = useState<Measurement[]>([])
  const [error, setError] = useState('')

  useEffect(() => {
    if (!selectedId) return
    api
      .parameters(selectedId)
      .then(setParams)
      .catch((e) => setError(e.message))
  }, [selectedId])

  const load = useCallback(async () => {
    if (!selectedId) return
    try {
      const list = await api.measurements(selectedId, { parameter: param, days, source: source || undefined, medium })
      setRows(list)
      setError('')
    } catch (e: any) {
      setError(e.message)
    }
  }, [selectedId, param, days, source, medium])

  const loadDays = useCallback(async () => {
    if (!selectedId) return
    try {
      setDayRows(await api.measurements(selectedId, { days, source: source || undefined, medium }))
    } catch (e: any) {
      setError(e.message)
    }
  }, [selectedId, days, source, medium])

  useEffect(() => {
    load()
  }, [load])
  useEffect(() => {
    if (view === 'day') loadDays()
  }, [loadDays, view])

  async function remove(id: number) {
    await api.deleteMeasurement(id)
    await load()
    if (view === 'day') await loadDays()
  }

  const meta = params.find((p) => p.key === param)
  const grouped = groupParams(params)

  const byDay: Record<string, Measurement[]> = {}
  for (const m of dayRows) {
    const day = m.measured_at.slice(0, 10)
    if (!byDay[day]) byDay[day] = []
    byDay[day].push(m)
  }
  const dayKeys = Object.keys(byDay).sort().reverse()

  return (
    <>
      {error && <div className="error-banner">{error}</div>}
      <div className="page-head">
        <div>
          <h1>Messungen</h1>
          <div className="sub">Verlauf je Parameter oder alle Werte eines Tages</div>
        </div>
        <div className="row">
          <div className="seg">
            <button type="button" className={view === 'chart' ? 'on' : ''} onClick={() => setView('chart')}>
              Verlauf
            </button>
            <button type="button" className={view === 'day' ? 'on' : ''} onClick={() => setView('day')}>
              Tagesansicht
            </button>
          </div>
          <a className="btn primary" href="/messung/neu">
            + Messung erfassen
          </a>
        </div>
      </div>

      <AmmoniaCalculator
        initialOpen={Boolean(calcDraft)}
        onAdopt={(v) =>
          navigate('/messung/neu', {
            state: {
              values: { ...(calcDraft?.values ?? {}), nh3: String(v.nh3), nh4: String(v.nh4) },
              at: calcDraft?.at,
              note: calcDraft?.note
            }
          })
        }
      />

      <div className="row" style={{ marginBottom: 16 }}>
        {view === 'chart' && (
          <select className="input" style={{ maxWidth: 280 }} value={param} onChange={(e) => setParam(e.target.value)}>
            {GROUP_ORDER.map((g) => {
              const list = grouped[g.id]
              if (!list || list.length === 0) return null
              return (
                <optgroup key={g.id} label={g.label}>
                  {list.map((p) => (
                    <option key={p.key} value={p.key}>
                      {p.short} · {p.label}
                    </option>
                  ))}
                </optgroup>
              )
            })}
          </select>
        )}
        <span className="spacer" />
        <div className="seg">
          {(['tank', 'osmosis'] as const).map((m) => (
            <button type="button" key={m} className={medium === m ? 'on' : ''} onClick={() => setMedium(m)}>
              {m === 'tank' ? 'Becken' : 'Osmose'}
            </button>
          ))}
        </div>
        <div className="seg">
          {['', 'manual', 'lab'].map((s) => (
            <button type="button" key={s} className={source === s ? 'on' : ''} onClick={() => setSource(s)}>
              {s === '' ? 'Alle' : s === 'manual' ? 'Manuell' : 'Labor'}
            </button>
          ))}
        </div>
        <div className="seg">
          {[7, 30, 90].map((d) => (
            <button type="button" key={d} className={days === d ? 'on' : ''} onClick={() => setDays(d)}>
              {d} Tage
            </button>
          ))}
        </div>
      </div>

      {view === 'chart' && (
        <>
          <div className="card" style={{ marginBottom: 16 }}>
            <h2>
              {meta ? `${meta.short} · ${meta.label}` : param} – {days} Tage
            </h2>
            <div className="card-sub">
              Korridor {fmtNum(meta?.corridor_min)}–{fmtNum(meta?.corridor_max)} {meta?.unit}
              {meta?.optimal != null && <> · Optimalwert {fmtNum(meta.optimal)}</>}
            </div>
            <CorridorChart
              data={[...rows].reverse().map((m) => ({ measured_at: m.measured_at, value: shownValue(m, calibrated) }))}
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
            <div className="table-scroll">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Datum</th>
                    <th className="num">Wert</th>
                    <th>Status</th>
                    <th>Quelle</th>
                    <th>Notiz</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {rows.map((m) => {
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
                        <td className="muted">{fmtDateTime(m.measured_at)}</td>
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
                        <td className="muted">{m.note || '–'}</td>
                        <td className="num">
                          <button type="button" className="btn ghost small danger" onClick={() => remove(m.id)}>
                            Löschen
                          </button>
                        </td>
                      </tr>
                    )
                  })}
                  {rows.length === 0 && (
                    <tr>
                      <td colSpan={6} className="muted">
                        Keine Messungen im Zeitraum.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {view === 'day' && (
        <div className="stack">
          {dayKeys.map((day) => (
            <div className="card" key={day}>
              <div className="row">
                <h2 style={{ margin: 0 }}>{fmtDate(day + 'T12:00:00')}</h2>
                <span className="badge info">{byDay[day].length} Werte</span>
              </div>
              <div className="table-scroll">
                <table className="tbl" style={{ marginTop: 8 }}>
                  <thead>
                    <tr>
                      <th>Parameter</th>
                      <th className="num">Wert</th>
                      <th>Status</th>
                      <th>Quelle</th>
                      <th>Uhrzeit</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {[...byDay[day]]
                      .sort((a, b) => (metaForSort(b) || '').localeCompare(metaForSort(a) || ''))
                      .map((m) => {
                        const pm = params.find((p) => p.key === m.parameter_key)
                        const shown = shownValue(m, calibrated)
                        const st = corridorStatus(
                          shown,
                          pm?.corridor_min,
                          pm?.corridor_max,
                          pm?.acceptable_min,
                          pm?.acceptable_max
                        )
                        return (
                          <tr key={m.id}>
                            <td>{pm ? `${pm.short} · ${pm.label}` : m.parameter_key}</td>
                            <td className="num">
                              {fmtNum(shown)} {pm?.unit}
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
                            <td className="muted">
                              {new Date(m.measured_at).toLocaleTimeString('de-DE', {
                                hour: '2-digit',
                                minute: '2-digit'
                              })}
                            </td>
                            <td className="num">
                              <button type="button" className="btn ghost small danger" onClick={() => remove(m.id)}>
                                Löschen
                              </button>
                            </td>
                          </tr>
                        )
                      })}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
          {dayKeys.length === 0 && <div className="card empty">Keine Messwerte im Zeitraum.</div>}
        </div>
      )}
    </>
  )
}

function metaForSort(m: Measurement): string {
  return m.parameter_key
}
