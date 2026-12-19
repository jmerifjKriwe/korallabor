import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAquarium } from '../App'
import { api } from '../api'
import type { LabParse, Parameter } from '../types'
import { fmtNum, toLocalInput } from '../lib/format'

export default function MeasurementForm() {
  const { selectedId } = useAquarium()
  const navigate = useNavigate()
  const [params, setParams] = useState<Parameter[]>([])
  const [values, setValues] = useState<Record<string, string>>({})
  const [at, setAt] = useState(toLocalInput(new Date()))
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  const [mode, setMode] = useState<'manual' | 'lab'>('manual')
  const [sampleNr, setSampleNr] = useState('')
  const [labText, setLabText] = useState('')
  const [parsed, setParsed] = useState<LabParse | null>(null)
  const [importing, setImporting] = useState(false)

  useEffect(() => {
    if (!selectedId) return
    api.parameters(selectedId).then(setParams).catch((e) => setError(e.message))
  }, [selectedId])

  const metaFor = (key: string) => params.find((p) => p.key === key)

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
      await api.addMeasurement(selectedId, { measured_at: new Date(at).toISOString(), note: note || undefined, entries })
      navigate('/messungen')
    } catch (e: any) {
      setError(e.message)
      setSaving(false)
    }
  }

  async function checkLab() {
    setError('')
    try {
      setParsed(await api.parseLab(labText))
    } catch (e: any) {
      setError(e.message)
    }
  }

  async function importLab() {
    if (!selectedId) return
    setImporting(true)
    try {
      await api.labImport(selectedId, { text: labText, sample_number: sampleNr || undefined, measured_at: new Date(at).toISOString() })
      navigate('/messungen')
    } catch (e: any) {
      setError(e.message)
      setImporting(false)
    }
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
          <button className={mode === 'manual' ? 'on' : ''} onClick={() => setMode('manual')}>Manuell</button>
          <button className={mode === 'lab' ? 'on' : ''} onClick={() => setMode('lab')}>Labor-Import</button>
        </div>
      </div>

      {mode === 'manual' && (
        <form onSubmit={submitManual} className="card" style={{ maxWidth: 820 }}>
          <div className="form-grid">
            {params.map((p) => (
              <div className="field" key={p.key}>
                <label htmlFor={'v-' + p.key}>{p.label}{p.unit ? ` (${p.unit})` : ''}</label>
                <input
                  id={'v-' + p.key}
                  className="input"
                  inputMode="decimal"
                  placeholder="–"
                  value={values[p.key] ?? ''}
                  onChange={(e) => setValues({ ...values, [p.key]: e.target.value })}
                />
                <span className="hint">Korridor {fmtNum(p.corridor_min)}–{fmtNum(p.corridor_max)}</span>
              </div>
            ))}
          </div>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="at">Zeitpunkt</label>
              <input id="at" className="input" type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="note">Notiz (optional)</label>
              <input id="note" className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="z. B. nach Wasserwechsel" />
            </div>
          </div>
          <div className="row">
            <button type="submit" className="btn primary" disabled={saving}>{saving ? 'Speichere …' : 'Speichern'}</button>
            <button type="button" className="btn ghost" onClick={() => navigate(-1)}>Abbrechen</button>
          </div>
        </form>
      )}

      {mode === 'lab' && (
        <div className="card" style={{ maxWidth: 820 }}>
          <h2>Laboranalyse importieren</h2>
          <div className="callout" style={{ marginBottom: 14 }}>
            Ein direkter Download aus dem Fauna-Marin-Lab ({'lab.faunamarin.de'}) ist von außen nicht möglich – die Analyse-Seite verlangt Login und Sicherheitscode.
            Kopiere stattdessen die Werte aus deinem Analysebericht in das Textfeld: Zeilen wie <em>„Ca 432 mg/l"</em> oder <em>„Ba 14 µg/l"</em> werden automatisch erkannt und zugeordnet.
          </div>
          <div className="form-grid">
            <div className="field">
              <label>Proben-Nummer (optional)</label>
              <input className="input" value={sampleNr} onChange={(e) => setSampleNr(e.target.value)} placeholder="z. B. 306600" />
            </div>
            <div className="field">
              <label>Zeitpunkt der Probe</label>
              <input className="input" type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} />
            </div>
          </div>
          <div className="field">
            <label>Analyse-Text</label>
            <textarea
              className="input" rows={10} value={labText} onChange={(e) => { setLabText(e.target.value); setParsed(null) }}
              placeholder={'KH 7,4 °dKH\nCalcium 432 mg/l\nBa 14 µg/l\nZn 0,004 mg/l'}
            />
          </div>
          <div className="row" style={{ marginBottom: 14 }}>
            <button className="btn" onClick={checkLab} disabled={!labText.trim()}>Prüfen</button>
            <button className="btn primary" onClick={importLab} disabled={!parsed || parsed.entries.length === 0 || importing}>
              {importing ? 'Importiere …' : `Importieren (${parsed?.entries.length ?? 0} Werte)`}
            </button>
            <button className="btn ghost" onClick={() => navigate(-1)}>Abbrechen</button>
          </div>
          {parsed && (
            <>
              {parsed.entries.length === 0 && <div className="callout high">Keine bekannten Messwerte erkannt – prüfe das Format des Textes.</div>}
              {parsed.entries.length > 0 && (
                <table className="tbl">
                  <thead><tr><th>Parameter</th><th className="num">Wert</th><th>Hinweis</th></tr></thead>
                  <tbody>
                    {parsed.entries.map((e) => {
                      const meta = metaFor(e.parameter_key)
                      return (
                        <tr key={e.parameter_key}>
                          <td>{meta ? `${meta.short} · ${meta.label}` : e.parameter_key}</td>
                          <td className="num">{fmtNum(e.value)} {meta?.unit}</td>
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