import { useEffect, useState } from 'react'
import { useAquarium } from '../App'
import { api } from '../api'
import type { Aquarium, Parameter } from '../types'
import { fmtNum } from '../lib/format'

export default function Settings() {
  const { selectedId, aquariums, reload, select } = useAquarium()
  const [current, setCurrent] = useState<Aquarium | null>(null)
  const [params, setParams] = useState<Parameter[]>([])
  const [name, setName] = useState('')
  const [volume, setVolume] = useState('')
  const [corridors, setCorridors] = useState<Record<string, { min: string; max: string }>>({})
  const [newName, setNewName] = useState('')
  const [newVolume, setNewVolume] = useState('100')
  const [error, setError] = useState('')
  const [savedHint, setSavedHint] = useState('')

  async function load() {
    if (!selectedId) return
    try {
      const [aq, ps] = await Promise.all([api.aquariums(), api.parameters(selectedId)])
      const mine = aq.find((a) => a.id === selectedId) || null
      setCurrent(mine)
      setName(mine?.name ?? '')
      setVolume(String(mine?.volume_liters ?? ''))
      setParams(ps)
      const c: Record<string, { min: string; max: string }> = {}
      for (const p of ps) c[p.key] = { min: p.corridor_min != null ? String(p.corridor_min) : '', max: p.corridor_max != null ? String(p.corridor_max) : '' }
      setCorridors(c)
      setError('')
    } catch (e: any) {
      setError(e.message)
    }
  }

  useEffect(() => { load() }, [selectedId])

  function flash(msg: string) {
    setSavedHint(msg)
    setTimeout(() => setSavedHint(''), 2500)
  }

  async function saveAquarium(e: React.FormEvent) {
    e.preventDefault()
    if (!selectedId) return
    await api.updateAquarium(selectedId, { name, volume_liters: Number(volume.replace(',', '.')) || 100 })
    await reload()
    await load()
    flash('Aquarium gespeichert.')
  }

  async function saveCorridor(key: string) {
    if (!selectedId) return
    const c = corridors[key]
    await api.updateCorridor(selectedId, key, {
      corridor_min: c.min === '' ? null : Number(c.min.replace(',', '.')),
      corridor_max: c.max === '' ? null : Number(c.max.replace(',', '.')),
    })
    await load()
    flash('Korridor gespeichert.')
  }

  async function createAquarium(e: React.FormEvent) {
    e.preventDefault()
    if (!newName.trim()) return
    const aq = await api.createAquarium({ name: newName.trim(), volume_liters: Number(newVolume.replace(',', '.')) || 100 })
    setNewName('')
    await reload()
    select(aq.id)
    flash('Aquarium angelegt.')
  }

  async function exportData() {
    if (!selectedId) return
    const [ov, ms] = await Promise.all([api.overview(selectedId), api.measurements(selectedId)])
    const blob = new Blob([JSON.stringify({ overview: ov, measurements: ms }, null, 2)], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `korallabor-export-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  return (
    <>
      {error && <div className="error-banner">{error}</div>}
      <div className="page-head">
        <div>
          <h1>Einstellungen</h1>
          <div className="sub">Aquarium, Korridore und Daten {savedHint && <span className="badge ok" style={{ marginLeft: 8 }}>{savedHint}</span>}</div>
        </div>
      </div>

      <div className="grid grid-2">
        <form className="card" onSubmit={saveAquarium}>
          <h2>Aquarium</h2>
          <div className="card-sub">Alle Daten werden pro Aquarium getrennt gespeichert.</div>
          <div className="field">
            <label>Name</label>
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="field">
            <label>Wasservolumen (Liter)</label>
            <input className="input" value={volume} onChange={(e) => setVolume(e.target.value)} inputMode="decimal" />
            <span className="hint">Netto-Volumen – Basis für Dosierungsberechnungen.</span>
          </div>
          <button className="btn primary" type="submit">Speichern</button>
          {aquariums.length > 1 && (
            <p className="muted" style={{ fontSize: 12, marginTop: 10 }}>
              {aquariums.length} Aquarien vorhanden – oben in der Kopfzeile umschaltbar.
            </p>
          )}
        </form>

        <form className="card" onSubmit={createAquarium}>
          <h2>Weiteres Aquarium</h2>
          <div className="card-sub">Mehrere Becken laufen getrennt nebeneinander.</div>
          <div className="field">
            <label>Name</label>
            <input className="input" value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="z. B. Nano 30 L" />
          </div>
          <div className="field">
            <label>Wasservolumen (Liter)</label>
            <input className="input" value={newVolume} onChange={(e) => setNewVolume(e.target.value)} inputMode="decimal" />
          </div>
          <button className="btn" type="submit">Aquarium anlegen</button>
        </form>

        <div className="card" style={{ gridColumn: '1 / -1' }}>
          <h2>Korridor pro Messwert</h2>
          <div className="card-sub">Zielbereich je Parameter – Grundlage für Status und Vorschläge.</div>
          <table className="tbl">
            <thead>
              <tr><th>Parameter</th><th>Einheit</th><th>Minimum</th><th>Maximum</th><th /></tr>
            </thead>
            <tbody>
              {params.map((p) => (
                <tr key={p.key}>
                  <td>{p.short} · {p.label}</td>
                  <td className="muted">{p.unit || '–'}</td>
                  <td>
                    <input
                      className="input" style={{ width: 110 }} inputMode="decimal"
                      value={corridors[p.key]?.min ?? ''}
                      onChange={(e) => setCorridors({ ...corridors, [p.key]: { ...corridors[p.key], min: e.target.value } })}
                    />
                  </td>
                  <td>
                    <input
                      className="input" style={{ width: 110 }} inputMode="decimal"
                      value={corridors[p.key]?.max ?? ''}
                      onChange={(e) => setCorridors({ ...corridors, [p.key]: { ...corridors[p.key], max: e.target.value } })}
                    />
                  </td>
                  <td className="num"><button className="btn small" type="button" onClick={() => saveCorridor(p.key)}>Speichern</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="card" style={{ gridColumn: '1 / -1' }}>
          <h2>Daten</h2>
          <div className="card-sub">Export als JSON – Messungen, Dosierung und Einstellungen des aktuellen Aquariums.</div>
          <button className="btn" onClick={exportData} type="button">Exportieren</button>
        </div>
      </div>
    </>
  )
}