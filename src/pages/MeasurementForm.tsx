import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAquarium } from '../App'
import { api } from '../api'
import type { Parameter } from '../types'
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

  useEffect(() => {
    if (!selectedId) return
    api.parameters(selectedId).then(setParams).catch((e) => setError(e.message))
  }, [selectedId])

  async function submit(e: React.FormEvent) {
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

  return (
    <>
      {error && <div className="error-banner">{error}</div>}
      <div className="page-head">
        <div>
          <h1>Messung erfassen</h1>
          <div className="sub">Leer lassen, was du nicht gemessen hast</div>
        </div>
      </div>

      <form onSubmit={submit} className="card" style={{ maxWidth: 760 }}>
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
    </>
  )
}