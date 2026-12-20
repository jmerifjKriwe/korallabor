import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useAquarium } from '../App'
import { api } from '../api'
import { dayStr, fmtDate, fmtDateTime, fmtNum, toLocalInput } from '../lib/format'
import { corridorText, GROUP_ORDER, groupParams, psuHint } from '../lib/groups'
import type { LabParse, Parameter } from '../types'

export default function MeasurementForm() {
  const { selectedId } = useAquarium()
  const navigate = useNavigate()
  const location = useLocation()
  const seed = location.state as { values?: Record<string, string>; at?: string; note?: string } | null
  const [params, setParams] = useState<Parameter[]>([])
  const [values, setValues] = useState<Record<string, string>>(() => seed?.values ?? {})
  const [at, setAt] = useState(() => seed?.at ?? toLocalInput(new Date()))
  const [note, setNote] = useState(seed?.note ?? '')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  const [mode, setMode] = useState<'manual' | 'lab'>('manual')
  const [sampleNr, setSampleNr] = useState('')
  const [labText, setLabText] = useState('')
  const [parsed, setParsed] = useState<LabParse | null>(null)
  const [shareMeta, setShareMeta] = useState<{
    kind: 'reef_icp' | 'osmosis'
    title: string
    sampleId: string | null
    location: string | null
    volumeLiters: number | null
    measuredAt: string | null
    analysisDate: string | null
  } | null>(null)
  const [importing, setImporting] = useState(false)
  const [labDay, setLabDay] = useState(() => dayStr())
  const [labTime, setLabTime] = useState('12:00')
  const [labResult, setLabResult] = useState<{
    inserted: number
    day: string
    medium: 'tank' | 'osmosis'
    compare: { parameter_key: string; manual_value: number; manual_at: string; lab_value: number; diff: number }[]
  } | null>(null)

  useEffect(() => {
    if (!selectedId) return
    api
      .parameters(selectedId)
      .then(setParams)
      .catch((e) => setError(e.message))
  }, [selectedId])

  const metaFor = (key: string) => params.find((p) => p.key === key)
  const grouped = groupParams(params)

  async function submitManual(e: React.FormEvent) {
    e.preventDefault()
    if (!selectedId) return
    const entries = Object.entries(values)
      .filter(([, v]) => v.trim() !== '')
      .map(([parameter_key, v]) => ({ parameter_key, value: Number(v.replace(',', '.')) }))
      .filter((x) => !Number.isNaN(x.value))
    if (entries.length === 0) {
      setError('Bitte mindestens einen Messwert eintragen.')
      return
    }
    setSaving(true)
    try {
      await api.addMeasurement(selectedId, {
        measured_at: new Date(at).toISOString(),
        note: note || undefined,
        entries
      })
      navigate('/messungen')
    } catch (e: any) {
      setError(e.message)
      setSaving(false)
    }
  }

  async function checkLab() {
    setError('')
    setLabResult(null)
    try {
      if (labText.trim()) {
        setParsed(await api.parseLab(labText))
        setShareMeta(null)
      } else if (sampleNr.trim()) {
        const share = await api.shareLab(sampleNr.trim())
        setParsed({ entries: share.entries, unknown: share.unknown })
        setShareMeta(share.meta)
        if (share.meta.measuredAt) {
          const d = new Date(share.meta.measuredAt)
          setLabDay(dayStr(d))
          setLabTime(`${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`)
        }
      } else {
        setError('Bitte Proben-Nummer eingeben oder Analyse-Text einfügen.')
      }
    } catch (e: any) {
      setError(e.message)
    }
  }

  async function importLab() {
    if (!selectedId) return
    setLabResult(null)
    if (!labDay || !labTime) {
      setError('Bitte Datum und Uhrzeit der Probenentnahme angeben.')
      return
    }
    const sampleAt = new Date(`${labDay}T${labTime}`)
    if (Number.isNaN(sampleAt.getTime())) {
      setError('Datum oder Uhrzeit ist ungültig.')
      return
    }
    setImporting(true)
    try {
      const medium = shareMeta?.kind === 'osmosis' ? 'osmosis' : 'tank'
      const measured_at = sampleAt.toISOString()
      const body = labText.trim()
        ? { text: labText, sample_number: sampleNr || undefined, measured_at, medium }
        : { sample_number: sampleNr, measured_at, medium }
      const result = await api.labImport(selectedId, body)
      setLabResult({ inserted: result.inserted, day: labDay, medium, compare: result.compare ?? [] })
    } catch (e: any) {
      setError(e.message)
    } finally {
      setImporting(false)
    }
  }

  function goToCalibration() {
    if (!labResult) return
    const from = new Date(`${labResult.day}T12:00:00`)
    from.setDate(from.getDate() - 90)
    navigate('/kalibrierung', { state: { periodFrom: dayStr(from), periodTo: labResult.day } })
  }

  return (
    <>
      {error && <div className="error-banner">{error}</div>}
      <div className="page-head">
        <div>
          <h1>Messung erfassen</h1>
          <div className="sub">manuell eintragen oder eine Laboranalyse importieren</div>
        </div>
        <div className="seg">
          <button type="button" className={mode === 'manual' ? 'on' : ''} onClick={() => setMode('manual')}>
            Manuell
          </button>
          <button type="button" className={mode === 'lab' ? 'on' : ''} onClick={() => setMode('lab')}>
            Labor-Import
          </button>
        </div>
      </div>

      {mode === 'manual' && (
        <form onSubmit={submitManual} className="card" style={{ maxWidth: 820 }}>
          <div className="row" style={{ marginBottom: 12 }}>
            <Link to="/messungen" state={{ calculatorDraft: { values, at, note } }} className="btn ghost small">
              NH₃/NH₄-Rechner (Salifert)
            </Link>
            <span className="muted" style={{ fontSize: 12 }}>
              Gesamtwert auf NH₃ und NH₄ aufteilen
            </span>
          </div>
          {GROUP_ORDER.map((g) => {
            // Relationswerte werden berechnet bzw. importiert, nicht von Hand erfasst.
            if (g.id === 'rel') return null
            const list = grouped[g.id]
            if (!list || list.length === 0) return null
            const grid = (
              <div className="form-grid">
                {list.map((p) => (
                  <div className="field" key={p.key}>
                    <label htmlFor={'v-' + p.key}>
                      {p.label}
                      {p.unit ? ` (${p.unit})` : ''}
                    </label>
                    <input
                      id={'v-' + p.key}
                      className="input"
                      inputMode="decimal"
                      placeholder="–"
                      value={values[p.key] ?? ''}
                      onChange={(e) => setValues({ ...values, [p.key]: e.target.value })}
                    />
                    <span className="hint">{psuHint(p.key, values[p.key] ?? '') ?? corridorText(p)}</span>
                  </div>
                ))}
              </div>
            )
            if (g.id === 'sonstige') {
              return (
                <details key={g.id} className="fold" style={{ marginBottom: 12 }}>
                  <summary>
                    {g.label} ({list.length})
                  </summary>
                  {grid}
                </details>
              )
            }
            return (
              <div key={g.id}>
                <h3>{g.label}</h3>
                {grid}
              </div>
            )
          })}
          <div className="form-grid">
            <div className="field">
              <label htmlFor="at">Zeitpunkt</label>
              <input
                id="at"
                className="input"
                type="datetime-local"
                value={at}
                onChange={(e) => setAt(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="note">Notiz (optional)</label>
              <input
                id="note"
                className="input"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="z. B. nach Wasserwechsel"
              />
            </div>
          </div>
          <div className="row">
            <button type="submit" className="btn primary" disabled={saving}>
              {saving ? 'Speichere …' : 'Speichern'}
            </button>
            <button type="button" className="btn ghost" onClick={() => navigate(-1)}>
              Abbrechen
            </button>
          </div>
        </form>
      )}

      {mode === 'lab' && (
        <div className="card" style={{ maxWidth: 820 }}>
          <h2>Laboranalyse importieren</h2>
          <div className="callout" style={{ marginBottom: 14 }}>
            Gib deine Proben-Nummer ein – die App lädt die öffentliche Share-Seite deiner Analyse (
            {'lab.faunamarin.de/de/share/analysis/<nr>'}) und liest alle Werte aus. Alternativ kannst du den
            Analyse-Text aus deinem Bericht einfügen (Zeilen wie <em>„Ca 432 mg/l"</em>).
          </div>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="sample-nr">Proben-Nummer (optional)</label>
              <input
                id="sample-nr"
                className="input"
                value={sampleNr}
                onChange={(e) => setSampleNr(e.target.value)}
                placeholder="z. B. 306600"
              />
            </div>
            <div className="field">
              <label htmlFor="lab-day">Tag der Probenentnahme</label>
              <input
                id="lab-day"
                className="input"
                type="date"
                required
                value={labDay}
                onChange={(e) => setLabDay(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="lab-time">Uhrzeit der Probe</label>
              <input
                id="lab-time"
                className="input"
                type="time"
                value={labTime}
                onChange={(e) => setLabTime(e.target.value)}
              />
            </div>
          </div>
          <div className="field">
            <label htmlFor="lab-text">Analyse-Text</label>
            <textarea
              id="lab-text"
              className="input"
              rows={10}
              value={labText}
              onChange={(e) => {
                setLabText(e.target.value)
                setParsed(null)
              }}
              placeholder={'KH 7,4 °dKH\nCalcium 432 mg/l\nBa 14 µg/l\nZn 0,004 mg/l'}
            />
          </div>
          <div className="row" style={{ marginBottom: 14 }}>
            <button type="button" className="btn" onClick={checkLab} disabled={!labText.trim() && !sampleNr.trim()}>
              Prüfen
            </button>
            <button
              type="button"
              className="btn primary"
              onClick={importLab}
              disabled={!parsed || parsed.entries.length === 0 || importing || labResult != null}
            >
              {importing ? 'Importiere …' : `Importieren (${parsed?.entries.length ?? 0} Werte)`}
            </button>
            <button type="button" className="btn ghost" onClick={() => navigate(-1)}>
              Abbrechen
            </button>
          </div>

          {labResult && (
            <>
              <div className="callout ok" style={{ marginBottom: 10 }}>
                {labResult.inserted} Laborwerte für den {fmtDate(labResult.day + 'T12:00:00')} importiert.
              </div>
              {labResult.compare.length > 0 ? (
                <div className="table-scroll" style={{ marginBottom: 10 }}>
                  <table className="tbl">
                    <thead>
                      <tr>
                        <th>Parameter</th>
                        <th className="num">Manuell</th>
                        <th className="num">ICP</th>
                        <th className="num">Abweichung</th>
                        <th>Manuelle Messung</th>
                      </tr>
                    </thead>
                    <tbody>
                      {labResult.compare.map((c) => {
                        const meta = metaFor(c.parameter_key)
                        return (
                          <tr key={c.parameter_key}>
                            <td>{meta ? `${meta.short} · ${meta.label}` : c.parameter_key}</td>
                            <td className="num">
                              {fmtNum(c.manual_value)} {meta?.unit}
                            </td>
                            <td className="num">
                              {fmtNum(c.lab_value)} {meta?.unit}
                            </td>
                            <td className="num">
                              {c.diff > 0 ? '+' : ''}
                              {fmtNum(c.diff)} {meta?.unit}
                            </td>
                            <td className="muted">{fmtDateTime(c.manual_at)}</td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="muted" style={{ fontSize: 12 }}>
                  {labResult.medium === 'osmosis'
                    ? 'Osmosewasser-Analyse – wird nicht gegen Beckenwerte kalibriert.'
                    : 'Keine manuelle Messung am selben Tag gefunden – es gibt noch kein Paar zum Kalibrieren.'}
                </p>
              )}
              <div className="row">
                {labResult.compare.length > 0 && (
                  <button type="button" className="btn primary" onClick={goToCalibration}>
                    Zur Kalibrierung
                  </button>
                )}
                <button type="button" className="btn ghost" onClick={() => navigate('/messungen')}>
                  Fertig
                </button>
              </div>
            </>
          )}

          {parsed && (
            <>
              {shareMeta && (
                <p className="muted" style={{ fontSize: 12 }}>
                  <span
                    className={'badge ' + (shareMeta.kind === 'osmosis' ? 'low' : 'info')}
                    style={{ marginRight: 8 }}
                  >
                    {shareMeta.kind === 'osmosis' ? 'Osmosewasser-Analyse' : 'Reef-ICP-Analyse'}
                  </span>
                  Proben-ID {shareMeta.sampleId ?? '–'}
                  {shareMeta.location ? ` · ${shareMeta.location}` : ''}
                  {shareMeta.volumeLiters ? ` · ${shareMeta.volumeLiters} l` : ''}
                  {shareMeta.measuredAt
                    ? ` · Entnahme ${new Date(shareMeta.measuredAt).toLocaleDateString('de-DE')}`
                    : ''}
                </p>
              )}
              {parsed.entries.length === 0 && (
                <div className="callout high">Keine bekannten Messwerte erkannt – prüfe das Format des Textes.</div>
              )}
              {parsed.entries.length > 0 && (
                <table className="tbl">
                  <thead>
                    <tr>
                      <th>Parameter</th>
                      <th className="num">Wert</th>
                      <th>Hinweis</th>
                    </tr>
                  </thead>
                  <tbody>
                    {parsed.entries.map((e) => {
                      const meta = metaFor(e.parameter_key)
                      return (
                        <tr key={e.parameter_key}>
                          <td>{meta ? `${meta.short} · ${meta.label}` : e.parameter_key}</td>
                          <td className="num">
                            {fmtNum(e.value)} {meta?.unit}
                          </td>
                          <td className="muted">{e.belowLimit ? 'unter Nachweisgrenze' : ''}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              )}
              {parsed.unknown.length > 0 && (
                <p className="muted" style={{ fontSize: 12 }}>
                  Nicht zugeordnet: {parsed.unknown.join(' · ')}
                </p>
              )}
            </>
          )}
        </div>
      )}
    </>
  )
}
