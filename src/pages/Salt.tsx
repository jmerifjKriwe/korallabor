import { useCallback, useEffect, useState } from 'react'
import { useAquarium } from '../App'
import { api } from '../api'
import { fmtDate, fmtDateTime, fmtNum } from '../lib/format'
import type { Aquarium, Salt as SaltType, WaterChange } from '../types'

const DEFAULT_FACTOR = 1.1142857142857

export default function Salt() {
  const { selectedId } = useAquarium()
  const [aq, setAq] = useState<Aquarium | null>(null)
  const [salts, setSalts] = useState<SaltType[]>([])
  const [changes, setChanges] = useState<WaterChange[]>([])
  const [current, setCurrent] = useState('')
  const [target, setTarget] = useState('')
  const [lastSalAt, setLastSalAt] = useState<string | null>(null)
  const [volume, setVolume] = useState('')
  const [saltId, setSaltId] = useState<string>('')
  const [wcLiters, setWcLiters] = useState('')
  const [wcNote, setWcNote] = useState('')
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    if (!selectedId) return
    try {
      const [aqList, sl, wc, params] = await Promise.all([
        api.aquariums(),
        api.salts(),
        api.waterChanges(selectedId),
        api.parameters(selectedId)
      ])
      const mine = aqList.find((a) => a.id === selectedId) || null
      setAq(mine)
      setSalts(sl)
      setChanges(wc)
      if (mine) {
        setVolume((v) => v || String(mine.volume_liters))
        setSaltId((s) => s || (mine.salt_id != null ? String(mine.salt_id) : ''))
      }
      const sal = params.find((p) => p.key === 'sal')
      const lastSal = sal?.last ?? null
      setLastSalAt(lastSal?.measured_at ?? null)
      setCurrent((v) => v || (lastSal ? fmtNum(lastSal.value, 2) : '35'))
      setTarget((v) => v || fmtNum(sal?.optimal ?? 35, 2))
      setError('')
    } catch (e: any) {
      setError(e.message)
    }
  }, [selectedId])

  useEffect(() => {
    load()
  }, [load])

  const num = (s: string) => Number(s.replace(',', '.'))
  const cur = num(current)
  const tgt = num(target)
  const vol = num(volume)
  const selectedSalt = salts.find((s) => s.id === Number(saltId))
  const factor = selectedSalt?.factor ?? DEFAULT_FACTOR

  let result: { tone: string; text: string } | null = null
  if ([cur, tgt, vol].every((x) => Number.isFinite(x) && x > 0)) {
    if (Math.abs(tgt - cur) < 0.05) {
      result = { tone: 'ok', text: 'Salinität passt zum Zielwert – nichts zu tun.' }
    } else if (tgt > cur) {
      const grams = (tgt - cur) * vol * factor
      result = {
        tone: 'low',
        text: `${fmtNum(grams, 0)} g Salz (${selectedSalt ? `${selectedSalt.brand} ${selectedSalt.name}` : 'gewähltes Salz'}) langsam in ${fmtNum(vol, 0)} l aufgelöst zugeben.`
      }
    } else {
      const liters = ((cur - tgt) * vol) / cur
      result = {
        tone: 'high',
        text: `Salinität senken: ca. ${fmtNum(liters, 1)} l Wasser durch Osmosewasser ersetzen (Wasserwechsel).`
      }
    }
  }

  async function addChange(e: React.FormEvent) {
    e.preventDefault()
    if (!selectedId || !wcLiters) return
    try {
      await api.addWaterChange(selectedId, {
        liters: num(wcLiters),
        salt_id: saltId ? Number(saltId) : null,
        salinity_before: Number.isFinite(cur) ? cur : null,
        salinity_after: Number.isFinite(tgt) ? tgt : null,
        note: wcNote || undefined
      })
      setWcLiters('')
      setWcNote('')
      await load()
    } catch (e: any) {
      setError(e.message)
    }
  }

  async function removeChange(id: number) {
    await api.deleteWaterChange(id)
    await load()
  }

  return (
    <>
      {error && <div className="error-banner">{error}</div>}
      <div className="page-head">
        <div>
          <h1>Salz &amp; Wasserwechsel</h1>
          <div className="sub">
            {aq ? `${aq.name} · ${fmtNum(aq.volume_liters, 0)} Liter` : ''} · Salinität angleichen nach dem
            Fauna-Marin-Salzrechner
          </div>
        </div>
      </div>

      <div className="grid grid-2">
        <div className="card">
          <h2>Salzrechner</h2>
          <div className="card-sub">Formel: Salzmenge = (Ziel − Ist) × Wassermenge × Faktor</div>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="mix-current">Ist-Salinität (psu)</label>
              <input
                id="mix-current"
                className="input"
                value={current}
                onChange={(e) => setCurrent(e.target.value)}
                inputMode="decimal"
              />
              {lastSalAt && (
                <div className="muted" style={{ fontSize: 12 }}>
                  letzte Messung vom {fmtDate(lastSalAt)}
                </div>
              )}
            </div>
            <div className="field">
              <label htmlFor="mix-target">Ziel-Salinität (psu)</label>
              <input
                id="mix-target"
                className="input"
                value={target}
                onChange={(e) => setTarget(e.target.value)}
                inputMode="decimal"
              />
            </div>
            <div className="field">
              <label htmlFor="mix-volume">Wasservolumen (Liter)</label>
              <input
                id="mix-volume"
                className="input"
                value={volume}
                onChange={(e) => setVolume(e.target.value)}
                inputMode="decimal"
              />
            </div>
            <div className="field">
              <label htmlFor="mix-salt">Salz</label>
              <select id="mix-salt" className="input" value={saltId} onChange={(e) => setSaltId(e.target.value)}>
                <option value="">– Standardfaktor –</option>
                {salts.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.brand} · {s.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          {result && <div className={'callout ' + result.tone}>{result.text}</div>}
          {!result && (
            <div className="empty">Werte eingeben, um die Salzmenge oder den Wasserwechsel zu berechnen.</div>
          )}
        </div>

        <form className="card" onSubmit={addChange}>
          <h2>Wasserwechsel erfassen</h2>
          <div className="card-sub">wird im Verlauf unten gespeichert</div>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="wc-liters">Menge (Liter)</label>
              <input
                id="wc-liters"
                className="input"
                value={wcLiters}
                onChange={(e) => setWcLiters(e.target.value)}
                inputMode="decimal"
                placeholder="z. B. 24"
              />
            </div>
            <div className="field">
              <label htmlFor="wc-salt">Salz</label>
              <select id="wc-salt" className="input" value={saltId} onChange={(e) => setSaltId(e.target.value)}>
                <option value="">– kein Salz –</option>
                {salts.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.brand} · {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="wc-note">Notiz</label>
              <input
                id="wc-note"
                className="input"
                value={wcNote}
                onChange={(e) => setWcNote(e.target.value)}
                placeholder="optional"
              />
            </div>
          </div>
          <button className="btn primary" type="submit">
            Wechsel speichern
          </button>
          <div className="table-scroll">
            <table className="tbl" style={{ marginTop: 12 }}>
              <thead>
                <tr>
                  <th>Datum</th>
                  <th className="num">Liter</th>
                  <th>Salz</th>
                  <th>Salinität</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {changes.map((w) => (
                  <tr key={w.id}>
                    <td className="muted">{fmtDateTime(w.changed_at)}</td>
                    <td className="num">{fmtNum(w.liters, 0)} l</td>
                    <td>{w.salt_brand ? `${w.salt_brand} ${w.salt_name}` : '–'}</td>
                    <td className="muted">
                      {w.salinity_before != null
                        ? `${fmtNum(w.salinity_before)} → ${fmtNum(w.salinity_after)} psu`
                        : '–'}
                    </td>
                    <td className="num">
                      <button className="btn ghost small danger" type="button" onClick={() => removeChange(w.id)}>
                        Löschen
                      </button>
                    </td>
                  </tr>
                ))}
                {changes.length === 0 && (
                  <tr>
                    <td colSpan={5} className="muted">
                      Noch keine Wasserwechsel erfasst.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </form>

        <div className="card" style={{ gridColumn: '1 / -1' }}>
          <h2>Hinweise</h2>
          <ul className="muted" style={{ fontSize: 13, margin: 0, paddingLeft: 18 }}>
            <li>Beim Erhöhen Salz langsam und aufgelöst zugeben – nie direkt ins Becken schütten.</li>
            <li>Zum Senken wird Beckenwasser durch Osmosewasser ersetzt; das Volumen bleibt dabei gleich.</li>
            <li>
              Der Faktor {fmtNum(DEFAULT_FACTOR, 4)} g/l/psu stammt aus dem Fauna-Marin-Rechner; salzspezifische
              Abweichungen lassen sich pro Salz einstellen.
            </li>
            <li>Die Faustformel ist eine Schätzung – immer mit der Spindel oder dem Refraktometer nachmessen.</li>
          </ul>
        </div>
      </div>
    </>
  )
}
