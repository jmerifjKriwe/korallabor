import { useCallback, useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { useAquarium } from '../App'
import { api } from '../api'
import { dayStr, fmtDate, fmtDateTime, fmtNum } from '../lib/format'
import type { CalibrationMethodChoice, CalibrationPreview, CalibrationPreviewRow, CalibrationWindow } from '../types'

const daysAgo = (n: number) => {
  const d = new Date()
  d.setDate(d.getDate() - n)
  return d
}

const METHOD_LABELS: Record<CalibrationMethodChoice, string> = {
  auto: 'Auto',
  offset: 'Versatz',
  factor: 'Faktor',
  off: 'aus'
}

export default function Calibration() {
  const { selectedId } = useAquarium()
  const location = useLocation()
  const preset = (location.state as { periodFrom?: string; periodTo?: string } | null) ?? null
  const [from, setFrom] = useState(preset?.periodFrom ?? dayStr(daysAgo(90)))
  const [to, setTo] = useState(preset?.periodTo ?? dayStr())
  const [preview, setPreview] = useState<CalibrationPreview | null>(null)
  const [methods, setMethods] = useState<Record<string, CalibrationMethodChoice>>({})
  const [windows, setWindows] = useState<CalibrationWindow[]>([])
  const [overwrite, setOverwrite] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [hint, setHint] = useState('')

  const loadWindows = useCallback(async () => {
    if (!selectedId) return
    try {
      setWindows(await api.calibrations(selectedId))
    } catch (e: any) {
      setError(e.message)
    }
  }, [selectedId])

  useEffect(() => {
    loadWindows()
  }, [loadWindows])

  // Aquarium gewechselt: die Vorschau gehört zum alten Becken und darf nicht mitwandern.
  useEffect(() => {
    if (selectedId == null) return
    setPreview(null)
    setMethods({})
    setOverwrite(false)
    setHint('')
    setError('')
  }, [selectedId])

  const methodOf = (p: CalibrationPreviewRow) => methods[p.parameter_key] ?? 'auto'

  const effectiveLabel = (p: CalibrationPreviewRow) => {
    const choice = methodOf(p)
    if (choice === 'auto') return p.auto_method === 'factor' ? 'Faktor' : 'Versatz'
    return METHOD_LABELS[choice]
  }

  const applyCount = preview
    ? preview.parameters.filter((p) => methodOf(p) !== 'off').reduce((n, p) => n + (p.targets_count || 0), 0)
    : 0

  async function runPreview() {
    if (!selectedId) return
    setBusy(true)
    setError('')
    setHint('')
    try {
      setPreview(await api.previewCalibration(selectedId, { period_from: from, period_to: to }))
      setMethods({})
      setOverwrite(false)
    } catch (e: any) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  async function apply() {
    if (!selectedId || !preview) return
    setBusy(true)
    setError('')
    setHint('')
    try {
      const r = await api.applyCalibration(selectedId, {
        period_from: preview.period_from,
        period_to: preview.period_to,
        methods,
        overwrite
      })
      setHint(
        `${r.corrected} Werte korrigiert${r.overwritten > 0 ? `, davon ${r.overwritten} überschrieben` : ''}${
          r.clamped > 0 ? `, ${r.clamped} auf 0 begrenzt` : ''
        }.`
      )
      setPreview(null)
      setOverwrite(false)
      await loadWindows()
    } catch (e: any) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  async function remove(w: CalibrationWindow) {
    if (!confirm('Fenster löschen? Die Korrekturen werden entfernt oder aus älteren Fenstern neu berechnet.')) return
    try {
      await api.deleteCalibration(w.id)
      await loadWindows()
    } catch (e: any) {
      setError(e.message)
    }
  }

  async function reapply(w: CalibrationWindow) {
    try {
      const r = await api.reapplyCalibration(w.id)
      setHint(`${r.corrected} Werte nachkorrigiert.`)
      await loadWindows()
    } catch (e: any) {
      setError(e.message)
    }
  }

  const dayLabel = (day: string) => fmtDate(`${day}T12:00:00`)

  return (
    <>
      {error && <div className="error-banner">{error}</div>}

      <div className="page-head">
        <div>
          <h1>Kalibrierung</h1>
          <div className="sub">Manuelle Messwerte an ICP-Analysen angleichen · Originale bleiben erhalten</div>
        </div>
      </div>

      <div className="card" style={{ marginBottom: 16 }}>
        <h2>Neues Kalibrierungsfenster</h2>
        <div className="card-sub">
          Nur Tage mit manueller Messung und ICP im Zeitraum werden gepaart. Die Korrektur gilt nur innerhalb des
          Zeitraums.
        </div>
        <div className="form-grid">
          <div className="field">
            <label htmlFor="cal-from">Von</label>
            <input id="cal-from" className="input" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="cal-to">Bis</label>
            <input id="cal-to" className="input" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          </div>
        </div>
        <div className="row" style={{ marginTop: 10 }}>
          <div className="seg">
            {[30, 90, 180].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => {
                  setFrom(dayStr(daysAgo(d)))
                  setTo(dayStr())
                }}
              >
                {d} Tage
              </button>
            ))}
          </div>
          <button type="button" className="btn primary" onClick={runPreview} disabled={busy || !selectedId}>
            {busy ? 'Rechne …' : 'Vorschau berechnen'}
          </button>
        </div>
      </div>

      {preview && (
        <div className="card" style={{ marginBottom: 16 }}>
          <div className="row">
            <div>
              <h2>
                Vorschau · {dayLabel(preview.period_from)} – {dayLabel(preview.period_to)}
              </h2>
              <div className="card-sub">
                {preview.parameters.length} Parameter mit Paaren · Korrektur wirkt nur in diesem Zeitraum
              </div>
            </div>
            <span className="spacer" />
            <button type="button" className="btn primary" onClick={apply} disabled={busy || applyCount === 0}>
              Anwenden · {applyCount} Werte
            </button>
          </div>

          {preview.overlaps > 0 && (
            <div className="callout low" style={{ marginTop: 12 }}>
              {preview.overlaps} Werte im Zeitraum sind bereits korrigiert.
              <label className="row" style={{ marginTop: 6, gap: 6 }}>
                <input type="checkbox" checked={overwrite} onChange={(e) => setOverwrite(e.target.checked)} />
                Bestehende Korrekturen überschreiben
              </label>
            </div>
          )}

          {preview.parameters.length === 0 ? (
            <div className="empty" style={{ marginTop: 12 }}>
              Keine gepaarten Tage im Zeitraum – an einem Tag müssen manuelle Messung und ICP für denselben Parameter
              vorliegen.
            </div>
          ) : (
            <div className="table-scroll" style={{ marginTop: 12 }}>
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Parameter</th>
                    <th className="num">Paare</th>
                    <th className="num">Manuell → ICP</th>
                    <th className="num">Versatz</th>
                    <th className="num">Faktor</th>
                    <th>Methode</th>
                    <th>Hinweis</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.parameters.map((p) => {
                    const first = p.pairs[0]
                    return (
                      <tr key={p.parameter_key}>
                        <td>
                          <div>
                            {p.short} · {p.label}
                          </div>
                          <details>
                            <summary className="muted" style={{ fontSize: 11, cursor: 'pointer' }}>
                              Paare ansehen
                            </summary>
                            <ul style={{ listStyle: 'none', padding: 0, margin: '4px 0 0', fontSize: 11 }}>
                              {p.pairs.map((pair) => (
                                <li key={`${pair.day}-${pair.manualId}-${pair.labAt}`} className="muted">
                                  {dayLabel(pair.day)} · manuell {fmtNum(pair.manualValue)} {p.unit} (
                                  {new Date(pair.manualAt).toLocaleTimeString('de-DE', {
                                    hour: '2-digit',
                                    minute: '2-digit'
                                  })}
                                  ) → ICP {fmtNum(pair.labValue)} {p.unit}
                                </li>
                              ))}
                            </ul>
                          </details>
                        </td>
                        <td className="num">{p.pairs.length}</td>
                        <td className="num">
                          {first ? (
                            <>
                              {fmtNum(first.manualValue)} → {fmtNum(first.labValue)} {p.unit}
                            </>
                          ) : (
                            '–'
                          )}
                        </td>
                        <td className="num">{p.offset != null ? fmtNum(p.offset) : '–'}</td>
                        <td className="num">{p.factor != null ? fmtNum(p.factor, 3) : '–'}</td>
                        <td>
                          <fieldset className="segmented small" aria-label={`Methode für ${p.short}`}>
                            {(Object.keys(METHOD_LABELS) as CalibrationMethodChoice[]).map((m) => (
                              <button
                                key={m}
                                type="button"
                                aria-pressed={methodOf(p) === m}
                                disabled={m === 'factor' && p.factor == null}
                                onClick={() => setMethods({ ...methods, [p.parameter_key]: m })}
                              >
                                {METHOD_LABELS[m]}
                              </button>
                            ))}
                          </fieldset>
                          <div className="muted" style={{ fontSize: 11, marginTop: 2 }}>
                            wirkt: {effectiveLabel(p)}
                          </div>
                        </td>
                        <td>
                          {p.pairs.length === 1 ? (
                            <span className="badge low">nur 1 Paar</span>
                          ) : p.factor == null ? (
                            <span className="muted">kein Faktor</span>
                          ) : (
                            <span className="badge ok">ok</span>
                          )}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {hint && (
        <div className="callout ok" style={{ marginBottom: 16 }}>
          {hint}
        </div>
      )}

      <div className="card">
        <h2>Gespeicherte Fenster</h2>
        <div className="card-sub">
          Jedes Fenster korrigiert nur seine eigenen Messwerte; Löschen rechnet ältere Fenster neu.
        </div>
        <div className="table-scroll">
          <table className="tbl">
            <thead>
              <tr>
                <th>Zeitraum</th>
                <th>Parameter</th>
                <th className="num">korrigierte Werte</th>
                <th>angewendet am</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {windows.map((w) => (
                <tr key={w.id}>
                  <td>
                    {dayLabel(w.period_from)} – {dayLabel(w.period_to)}
                  </td>
                  <td>{w.parameters.map((p) => p.short).join(' / ') || '–'}</td>
                  <td className="num">
                    {w.corrected}
                    {w.missing > 0 && (
                      <span className="badge low" style={{ marginLeft: 6 }}>
                        {w.missing} neu
                      </span>
                    )}
                  </td>
                  <td className="muted">{w.applied_at ? fmtDateTime(w.applied_at) : '–'}</td>
                  <td className="num">
                    {w.missing > 0 && (
                      <button type="button" className="btn small" onClick={() => reapply(w)}>
                        Neu anwenden
                      </button>
                    )}{' '}
                    <button type="button" className="btn ghost small danger" onClick={() => remove(w)}>
                      Löschen
                    </button>
                  </td>
                </tr>
              ))}
              {windows.length === 0 && (
                <tr>
                  <td colSpan={5} className="muted">
                    Noch keine Kalibrierung angewendet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </>
  )
}
