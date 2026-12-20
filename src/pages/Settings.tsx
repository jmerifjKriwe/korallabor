import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAquarium } from '../App'
import { api } from '../api'
import { fmtNum } from '../lib/format'
import { GROUP_ORDER, groupParams } from '../lib/groups'
import { pushSupported, urlBase64ToUint8Array } from '../lib/push'
import type { Aquarium, Parameter, Salt } from '../types'

export default function Settings() {
  const { selectedId, aquariums, reload, select, setCalibrated } = useAquarium()
  const [params, setParams] = useState<Parameter[]>([])
  const [salts, setSalts] = useState<Salt[]>([])
  const [name, setName] = useState('')
  const [volume, setVolume] = useState('')
  const [saltId, setSaltId] = useState<string>('')
  const [reminderDays, setReminderDays] = useState('7')
  const [todoDueTime, setTodoDueTime] = useState('12:00')
  const [calibrationDefault, setCalibrationDefault] = useState<'original' | 'calibrated'>('original')
  const [corridors, setCorridors] = useState<Record<string, { min: string; max: string; amin: string; amax: string }>>(
    {}
  )
  const [newName, setNewName] = useState('')
  const [newVolume, setNewVolume] = useState('100')
  const [saltBrand, setSaltBrand] = useState('')
  const [saltName, setSaltName] = useState('')
  const [saltFactor, setSaltFactor] = useState('')
  const [error, setError] = useState('')
  const [savedHint, setSavedHint] = useState('')
  const [csvText, setCsvText] = useState('')
  const [csvPreview, setCsvPreview] = useState<null | {
    aquariumLabel: string | null
    rows: number
    values: number
    first: string | null
    last: string | null
    perParameter: Record<string, { count: number; min: number; max: number }>
  }>(null)
  const [csvResult, setCsvResult] = useState('')
  const [pushReady, setPushReady] = useState(false)
  const [pushEnabled, setPushEnabled] = useState(false)
  const [pushEndpoint, setPushEndpoint] = useState<string | null>(null)
  const [pushTopics, setPushTopics] = useState<Record<string, boolean>>({ measurements: true, todos: true })
  const [pushHint, setPushHint] = useState('')
  const [pushBusy, setPushBusy] = useState(false)

  const load = useCallback(async () => {
    if (!selectedId) return
    try {
      const [aq, ps, sl] = await Promise.all([api.aquariums(), api.parameters(selectedId), api.salts()])
      const mine = aq.find((a) => a.id === selectedId) || null
      setName(mine?.name ?? '')
      setVolume(String(mine?.volume_liters ?? ''))
      setSaltId(mine?.salt_id != null ? String(mine.salt_id) : '')
      setReminderDays(String(mine?.reminder_days ?? 7))
      setParams(ps)
      setSalts(sl)
      const c: Record<string, { min: string; max: string; amin: string; amax: string }> = {}
      for (const p of ps) {
        c[p.key] = {
          min: p.corridor_min != null ? String(p.corridor_min) : '',
          max: p.corridor_max != null ? String(p.corridor_max) : '',
          amin: p.acceptable_min != null ? String(p.acceptable_min) : '',
          amax: p.acceptable_max != null ? String(p.acceptable_max) : ''
        }
      }
      setCorridors(c)
      setError('')
    } catch (e: any) {
      setError(e.message)
    }
  }, [selectedId])

  const refreshPush = useCallback(async () => {
    if (!pushSupported()) return
    setPushReady(true)
    const reg = await navigator.serviceWorker.getRegistration()
    if (!reg) {
      setPushHint('Service Worker noch nicht aktiv – Push geht nur im Produktions-Build (npm run build && npm start).')
      return
    }
    const sub = await reg.pushManager.getSubscription()
    if (!sub) return
    setPushEndpoint(sub.endpoint)
    setPushEnabled(true)
    try {
      const res = await api.pushTopics(sub.endpoint)
      if (res.topics)
        setPushTopics({ measurements: res.topics.includes('measurements'), todos: res.topics.includes('todos') })
    } catch {
      // Subscription serverseitig unbekannt – wird beim nächsten Aktivieren neu gespeichert.
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])
  useEffect(() => {
    refreshPush()
  }, [refreshPush])
  useEffect(() => {
    api
      .settings()
      .then((s) => {
        setTodoDueTime(s.todo_due_time)
        setCalibrationDefault(s.calibration_default)
      })
      .catch(() => {})
  }, [])

  function flash(msg: string) {
    setSavedHint(msg)
    setTimeout(() => setSavedHint(''), 2500)
  }

  const num = (v: string) => (v === '' ? null : Number(v.replace(',', '.')))

  async function saveAquarium(e: React.FormEvent) {
    e.preventDefault()
    if (!selectedId) return
    await api.updateAquarium(selectedId, {
      name,
      volume_liters: Number(volume.replace(',', '.')) || 100,
      salt_id: saltId === '' ? null : Number(saltId),
      reminder_days: Number(reminderDays) || 7
    })
    await reload()
    await load()
    flash('Aquarium gespeichert.')
  }

  async function saveTodoDueTime(e: React.FormEvent) {
    e.preventDefault()
    try {
      const s = await api.updateSettings({ todo_due_time: todoDueTime })
      setTodoDueTime(s.todo_due_time)
      flash('Standard-Uhrzeit gespeichert.')
    } catch (err: any) {
      setError(err.message)
    }
  }

  async function saveCalibrationDefault(value: 'original' | 'calibrated') {
    try {
      const s = await api.updateSettings({ calibration_default: value })
      setCalibrationDefault(s.calibration_default)
      setCalibrated(s.calibration_default === 'calibrated')
      flash('Kalibrierungs-Vorauswahl gespeichert.')
    } catch (err: any) {
      setError(err.message)
    }
  }

  async function saveCorridor(key: string) {
    if (!selectedId) return
    const c = corridors[key]
    await api.updateCorridor(selectedId, key, {
      corridor_min: num(c.min),
      corridor_max: num(c.max),
      acceptable_min: num(c.amin),
      acceptable_max: num(c.amax)
    })
    await load()
    flash('Korridor gespeichert.')
  }

  async function createAquarium(e: React.FormEvent) {
    e.preventDefault()
    if (!newName.trim()) return
    const aq = await api.createAquarium({
      name: newName.trim(),
      volume_liters: Number(newVolume.replace(',', '.')) || 100
    })
    setNewName('')
    await reload()
    select(aq.id)
    flash('Aquarium angelegt.')
  }

  async function addSalt(e: React.FormEvent) {
    e.preventDefault()
    if (!saltBrand.trim() || !saltName.trim()) return
    await api.createSalt({
      brand: saltBrand.trim(),
      name: saltName.trim(),
      factor: saltFactor ? Number(saltFactor.replace(',', '.')) : undefined
    })
    setSaltBrand('')
    setSaltName('')
    setSaltFactor('')
    await load()
    flash('Salz angelegt.')
  }

  async function removeSalt(id: number) {
    if (!confirm('Salz wirklich löschen?')) return
    await api.deleteSalt(id)
    await load()
  }

  async function onCsvFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file || !selectedId) return
    const text = await file.text()
    setCsvText(text)
    setCsvResult('')
    try {
      setCsvPreview(await api.previewCsv(selectedId, text))
    } catch (err: any) {
      setError(err.message)
    }
  }

  async function doCsvImport() {
    if (!selectedId || !csvText) return
    try {
      const r = await api.importCsv(selectedId, csvText)
      setCsvResult(`${r.inserted} Messwerte importiert, ${r.duplicates} Duplikate übersprungen.`)
      setCsvPreview(null)
      setCsvText('')
    } catch (err: any) {
      setError(err.message)
    }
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

  function selectedPushTopics(topics = pushTopics) {
    return Object.entries(topics)
      .filter(([, on]) => on)
      .map(([key]) => key)
  }

  async function togglePush(on: boolean) {
    if (pushBusy) return
    setPushBusy(true)
    setPushHint('')
    try {
      const reg = await navigator.serviceWorker.getRegistration()
      if (!reg) {
        setPushHint('Service Worker nicht aktiv – Push geht nur im Produktions-Build.')
        return
      }
      if (!on) {
        const sub = await reg.pushManager.getSubscription()
        if (sub) {
          await api.pushUnsubscribe(sub.endpoint)
          await sub.unsubscribe()
        }
        setPushEnabled(false)
        setPushEndpoint(null)
        setPushHint('Benachrichtigungen aus.')
        return
      }
      if (Notification.permission === 'denied') {
        setPushHint('Benachrichtigungen sind im Browser blockiert – dort für diese Seite erlauben.')
        return
      }
      const permission = await Notification.requestPermission()
      if (permission !== 'granted') {
        setPushHint('Berechtigung nicht erteilt.')
        return
      }
      const cfg = await api.pushConfig()
      let sub = await reg.pushManager.getSubscription()
      if (!sub) {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(cfg.publicKey) as BufferSource
        })
      }
      await api.pushSubscribe({
        subscription: sub.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } },
        topics: selectedPushTopics()
      })
      setPushEndpoint(sub.endpoint)
      setPushEnabled(true)
      const test = await api.pushTest(sub.endpoint)
      setPushHint(
        test.sent > 0
          ? 'Aktiviert – Test-Benachrichtigung gesendet.'
          : 'Aktiviert, aber der Test konnte nicht zugestellt werden.'
      )
    } catch (err: any) {
      setPushHint(err.message || String(err))
    } finally {
      setPushBusy(false)
    }
  }

  async function togglePushTopic(key: string, on: boolean) {
    const next = { ...pushTopics, [key]: on }
    setPushTopics(next)
    if (!pushEndpoint) return
    try {
      await api.pushSetTopics(pushEndpoint, selectedPushTopics(next))
    } catch (err: any) {
      setPushHint(err.message || String(err))
    }
  }

  async function sendPushTest() {
    if (!pushEndpoint || pushBusy) return
    setPushBusy(true)
    setPushHint('')
    try {
      const res = await api.pushTest(pushEndpoint)
      setPushHint(res.sent > 0 ? 'Test-Benachrichtigung gesendet.' : 'Test konnte nicht zugestellt werden.')
    } catch (err: any) {
      setPushHint(err.message || String(err))
    } finally {
      setPushBusy(false)
    }
  }

  const grouped = groupParams(params)
  const saltOptions = salts.map((s) => (
    <option key={s.id} value={s.id}>
      {s.brand} · {s.name}
    </option>
  ))

  return (
    <>
      {error && <div className="error-banner">{error}</div>}
      <div className="page-head">
        <div>
          <h1>Einstellungen</h1>
          <div className="sub">
            Aquarium, Korridore, Salze und Daten{' '}
            {savedHint && (
              <span className="badge ok" style={{ marginLeft: 8 }}>
                {savedHint}
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="grid grid-2">
        <form className="card" onSubmit={saveAquarium}>
          <h2>Aquarium</h2>
          <div className="card-sub">Alle Daten werden pro Aquarium getrennt gespeichert.</div>
          <div className="field">
            <label htmlFor="aquarium-name">Name</label>
            <input id="aquarium-name" className="input" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="aquarium-volume">Wasservolumen (Liter)</label>
              <input
                id="aquarium-volume"
                className="input"
                value={volume}
                onChange={(e) => setVolume(e.target.value)}
                inputMode="decimal"
              />
              <span className="hint">Netto-Volumen – Basis für Dosier- und Salzberechnungen.</span>
            </div>
            <div className="field">
              <label htmlFor="aquarium-reminder">Mess-Erinnerung (Tage)</label>
              <input
                id="aquarium-reminder"
                className="input"
                value={reminderDays}
                onChange={(e) => setReminderDays(e.target.value)}
                inputMode="numeric"
              />
            </div>
          </div>
          <div className="field">
            <label htmlFor="aquarium-salt">Verwendetes Salz</label>
            <select id="aquarium-salt" className="input" value={saltId} onChange={(e) => setSaltId(e.target.value)}>
              <option value="">– kein Salz hinterlegt –</option>
              {saltOptions}
            </select>
          </div>
          <button className="btn primary" type="submit">
            Speichern
          </button>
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
            <label htmlFor="new-aquarium-name">Name</label>
            <input
              id="new-aquarium-name"
              className="input"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="z. B. Nano 30 L"
            />
          </div>
          <div className="field">
            <label htmlFor="new-aquarium-volume">Wasservolumen (Liter)</label>
            <input
              id="new-aquarium-volume"
              className="input"
              value={newVolume}
              onChange={(e) => setNewVolume(e.target.value)}
              inputMode="decimal"
            />
          </div>
          <button className="btn" type="submit">
            Aquarium anlegen
          </button>
        </form>

        <div className="card">
          <h2>Benachrichtigungen</h2>
          <div className="card-sub">Gilt für dieses Gerät – z. B. die installierte App auf dem Handy.</div>
          {!pushReady && (
            <p className="muted" style={{ fontSize: 13 }}>
              Push wird hier nicht unterstützt: Der Browser braucht HTTPS (Reverse Proxy) und muss Benachrichtigungen
              erlauben.
            </p>
          )}
          {pushReady && (
            <>
              <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <input
                  type="checkbox"
                  checked={pushEnabled}
                  disabled={pushBusy}
                  onChange={(e) => togglePush(e.target.checked)}
                />
                Benachrichtigungen aktivieren
                {!pushEnabled && (
                  <span className="muted" style={{ fontSize: 12 }}>
                    (sendet sofort einen Test)
                  </span>
                )}
              </label>
              {pushEnabled && (
                <>
                  <div style={{ marginTop: 12 }}>
                    <label style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 6 }}>
                      <input
                        type="checkbox"
                        checked={!!pushTopics.measurements}
                        onChange={(e) => togglePushTopic('measurements', e.target.checked)}
                      />
                      Mess-Erinnerungen, wenn eine Messung fällig ist
                    </label>
                    <label style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 6 }}>
                      <input
                        type="checkbox"
                        checked={!!pushTopics.todos}
                        onChange={(e) => togglePushTopic('todos', e.target.checked)}
                      />
                      Todos
                      <span className="muted" style={{ fontSize: 12 }}>
                        (vorbereitet – greift, sobald es Todos gibt)
                      </span>
                    </label>
                  </div>
                  <button
                    className="btn small"
                    type="button"
                    style={{ marginTop: 12 }}
                    onClick={sendPushTest}
                    disabled={pushBusy}
                  >
                    Test senden
                  </button>
                </>
              )}
              {pushHint && (
                <p className="muted" style={{ fontSize: 12, marginTop: 10 }}>
                  {pushHint}
                </p>
              )}
            </>
          )}
        </div>

        <div className="card" style={{ gridColumn: '1 / -1' }}>
          <h2>Korridor pro Messwert</h2>
          <div className="card-sub">
            Grün = guter Bereich (Korridor), gelb = akzeptabler Bereich. Vorgaben folgen veröffentlichten Richtwerten,
            wo vorhanden – frei anpassbar. Auch die Relationskorridore sind solche Vorschläge und lassen sich hier pro
            Becken überschreiben.
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table className="tbl">
              <thead>
                <tr>
                  <th>Parameter</th>
                  <th>Einheit</th>
                  <th>Min (akzeptabel)</th>
                  <th>Min (Korridor)</th>
                  <th>Max (Korridor)</th>
                  <th>Max (akzeptabel)</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {GROUP_ORDER.flatMap((g) => {
                  const list = grouped[g.id] || []
                  if (list.length === 0) return []
                  return [
                    <tr key={'g-' + g.id}>
                      <td colSpan={7} style={{ color: 'var(--primary)', fontWeight: 600, paddingTop: 16 }}>
                        {g.label}
                      </td>
                    </tr>,
                    ...list.map((p) => (
                      <tr key={p.key}>
                        <td>
                          {p.short} · {p.label}
                        </td>
                        <td className="muted">{p.unit || '–'}</td>
                        {(['amin', 'min', 'max', 'amax'] as const).map((field) => (
                          <td key={field}>
                            <input
                              className="input"
                              style={{ width: 92 }}
                              inputMode="decimal"
                              value={corridors[p.key]?.[field] ?? ''}
                              onChange={(e) =>
                                setCorridors({
                                  ...corridors,
                                  [p.key]: { ...corridors[p.key], [field]: e.target.value }
                                })
                              }
                            />
                          </td>
                        ))}
                        <td className="num">
                          <button className="btn small" type="button" onClick={() => saveCorridor(p.key)}>
                            Speichern
                          </button>
                        </td>
                      </tr>
                    ))
                  ]
                })}
              </tbody>
            </table>
          </div>
        </div>

        <form className="card" onSubmit={addSalt}>
          <h2>Salze</h2>
          <div className="card-sub">
            Auswahl für den Salzrechner – Faktor: Gramm Salz je Liter und psu (Standard 1,1143).
          </div>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="salt-brand">Marke</label>
              <input
                id="salt-brand"
                className="input"
                value={saltBrand}
                onChange={(e) => setSaltBrand(e.target.value)}
                placeholder="z. B. Tropic Marin"
              />
            </div>
            <div className="field">
              <label htmlFor="salt-name">Produkt</label>
              <input
                id="salt-name"
                className="input"
                value={saltName}
                onChange={(e) => setSaltName(e.target.value)}
                placeholder="z. B. Pro Reef"
              />
            </div>
            <div className="field">
              <label htmlFor="salt-factor">Faktor (g/l/psu)</label>
              <input
                id="salt-factor"
                className="input"
                value={saltFactor}
                onChange={(e) => setSaltFactor(e.target.value)}
                placeholder="1,1143"
                inputMode="decimal"
              />
            </div>
          </div>
          <button className="btn" type="submit">
            Salz hinzufügen
          </button>
          <div className="table-scroll">
            <table className="tbl" style={{ marginTop: 12 }}>
              <tbody>
                {salts.map((s) => (
                  <tr key={s.id}>
                    <td>
                      {s.brand} · {s.name}
                    </td>
                    <td className="muted num">{fmtNum(s.factor, 4)} g/l/psu</td>
                    <td className="num">
                      <button className="btn ghost small danger" type="button" onClick={() => removeSalt(s.id)}>
                        Löschen
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </form>

        <div className="card" style={{ gridColumn: '1 / -1' }}>
          <h2>Aqua-Calculator-Import</h2>
          <div className="card-sub">
            CSV-Export deines bisherigen Aqua Calculators einlesen – erst Vorschau, dann Import in das aktuelle
            Aquarium.
          </div>
          <input type="file" accept=".csv,text/csv" onChange={onCsvFile} />
          {csvPreview && (
            <>
              <p className="muted" style={{ fontSize: 13 }}>
                {csvPreview.aquariumLabel && <>{csvPreview.aquariumLabel} · </>}
                {csvPreview.rows} Messzeilen · {csvPreview.values} Werte
                {csvPreview.first && csvPreview.last && (
                  <>
                    {' '}
                    · {new Date(csvPreview.first).toLocaleDateString('de-DE')} –{' '}
                    {new Date(csvPreview.last).toLocaleDateString('de-DE')}
                  </>
                )}
              </p>
              <div className="chips">
                {Object.entries(csvPreview.perParameter).map(([key, v]) => (
                  <span key={key} className="badge info">
                    {params.find((p) => p.key === key)?.short ?? key}: {v.count} ({fmtNum(v.min)}–{fmtNum(v.max)})
                  </span>
                ))}
              </div>
              <div className="row" style={{ marginTop: 12 }}>
                <button className="btn primary" onClick={doCsvImport} type="button">
                  Importieren
                </button>
                <button
                  type="button"
                  className="btn ghost"
                  onClick={() => {
                    setCsvPreview(null)
                    setCsvText('')
                  }}
                >
                  Verwerfen
                </button>
              </div>
            </>
          )}
          {csvResult && (
            <div className="callout ok" style={{ marginTop: 12 }}>
              {csvResult}
            </div>
          )}
        </div>

        <form className="card" onSubmit={saveTodoDueTime}>
          <h2>Aufgaben</h2>
          <div className="card-sub">
            Gilt global für alle Aquarien – Aufgaben ohne eigene Uhrzeit erinnern zu dieser Zeit.
          </div>
          <div className="field">
            <label htmlFor="todo-default-time">Standard-Uhrzeit</label>
            <input
              id="todo-default-time"
              type="time"
              className="input"
              required
              value={todoDueTime}
              onChange={(e) => setTodoDueTime(e.target.value)}
            />
          </div>
          <button className="btn primary" type="submit">
            Speichern
          </button>
        </form>

        <div className="card">
          <h2>Kalibrierung</h2>
          <div className="card-sub">
            Vorauswahl für den Schalter „Kalibriert“ in den Ansichten – er schaltet zwischen Original- und korrigierten
            Messwerten um.
          </div>
          <fieldset className="segmented" aria-label="Vorauswahl Kalibrierung">
            <button
              type="button"
              aria-pressed={calibrationDefault === 'original'}
              onClick={() => saveCalibrationDefault('original')}
            >
              Original
            </button>
            <button
              type="button"
              aria-pressed={calibrationDefault === 'calibrated'}
              onClick={() => saveCalibrationDefault('calibrated')}
            >
              Kalibriert
            </button>
          </fieldset>
          <div className="row" style={{ marginTop: 12 }}>
            <Link to="/kalibrierung" className="btn">
              Fenster verwalten
            </Link>
          </div>
        </div>

        <div className="card">
          <h2>Daten</h2>
          <div className="card-sub">
            Export als JSON – Messungen, Dosierung und Einstellungen des aktuellen Aquariums.
          </div>
          <button className="btn" onClick={exportData} type="button">
            Exportieren
          </button>
        </div>
      </div>
    </>
  )
}
