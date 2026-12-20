import { useCallback, useEffect, useId, useState } from 'react'
import { Bar, BarChart, ResponsiveContainer } from 'recharts'
import { useAquarium } from '../App'
import { api } from '../api'
import { fmtDate, fmtNum, fmtPause } from '../lib/format'
import { PRODUCT_PRESETS, presetFormState } from '../lib/productPresets'
import { cssVar } from '../lib/theme'
import type { DosingProduct, Overview, Parameter, Suggestion } from '../types'

function History({ data }: { data: { day: string; ml: number }[] }) {
  return (
    <div style={{ height: 54, marginTop: 8 }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data}>
          <Bar
            dataKey="ml"
            fill={cssVar('--primary')}
            fillOpacity={0.55}
            radius={[3, 3, 0, 0]}
            isAnimationActive={false}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}

// Wirkung je ml nach dem Fauna-Marin-Ready2Reef-Rechner (5 ml je 100 l ⇒ 0,28 °dKH, 2 mg/l Ca)
export function r2rEffect(key: string, volume: number): number {
  if (!volume || volume <= 0) return 0
  if (key === 'kh') return (0.28 / 5) * (100 / volume)
  if (key === 'ca') return (2 / 5) * (100 / volume)
  return 0
}

function LinkEditor({
  params,
  volume,
  links,
  setLinks
}: {
  params: Parameter[]
  volume: number
  links: Record<string, { on: boolean; effect: string }>
  setLinks: (l: Record<string, { on: boolean; effect: string }>) => void
}) {
  function applyR2R() {
    const next = { ...links }
    for (const key of ['kh', 'ca']) {
      const eff = r2rEffect(key, volume)
      if (eff > 0) next[key] = { on: true, effect: String(Math.round(eff * 10000) / 10000) }
    }
    setLinks(next)
  }
  return (
    <div className="field">
      <div className="row" style={{ marginBottom: 6 }}>
        <span style={{ margin: 0 }}>Verknüpfte Messwerte &amp; Wirkung je ml</span>
        <span className="spacer" />
        <button
          type="button"
          className="btn small"
          onClick={applyR2R}
          title="Wirkung je ml aus Herstellerangaben für dieses Beckenvolumen einsetzen"
        >
          Ready2Reef-Werte einsetzen
        </button>
      </div>
      {params.map((x) => {
        const st = links[x.key] ?? { on: false, effect: '' }
        return (
          <div className="row" key={x.key} style={{ marginBottom: 6 }}>
            <label className="row" style={{ gap: 6, width: 190 }}>
              <input
                type="checkbox"
                checked={st.on}
                onChange={(e) => setLinks({ ...links, [x.key]: { ...st, on: e.target.checked } })}
              />
              {x.short} · {x.label}
            </label>
            <input
              className="input"
              style={{ width: 120 }}
              placeholder={`${x.unit}/ml`}
              value={st.effect}
              disabled={!st.on}
              onChange={(e) => setLinks({ ...links, [x.key]: { ...st, effect: e.target.value } })}
              inputMode="decimal"
            />
            {st.on && st.effect && (
              <span className="muted" style={{ fontSize: 11 }}>
                {x.unit} je ml
              </span>
            )}
          </div>
        )
      })}
    </div>
  )
}

function ProductCard({
  p,
  params,
  today,
  volume,
  onChanged,
  suggestions,
  onApply
}: {
  p: DosingProduct
  params: Parameter[]
  today: string
  volume: number
  onChanged: () => void
  suggestions: Suggestion[]
  onApply: (s: Suggestion) => void
}) {
  const [amount, setAmount] = useState(String(p.daily_target_ml || 1))
  const [editing, setEditing] = useState(false)
  const [dosing, setDosing] = useState(false)
  const [justDosed, setJustDosed] = useState('')
  // Jede Karte bekommt eigene IDs – die Karte wird pro Produkt mehrfach gerendert.
  const uid = useId()
  useEffect(() => {
    setAmount(String(p.daily_target_ml || 1))
  }, [p.daily_target_ml])
  const [name, setName] = useState(p.name)
  const [target, setTarget] = useState(String(p.daily_target_ml))
  const [pausedUntil, setPausedUntil] = useState(
    p.paused_until && p.paused_until.length > 10 ? p.paused_until.slice(0, 16) : ''
  )
  const [dosesPerDay, setDosesPerDay] = useState(String(p.doses_per_day || 1))
  const [links, setLinks] = useState<Record<string, { on: boolean; effect: string }>>(() => {
    const map: Record<string, { on: boolean; effect: string }> = {}
    for (const l of p.links) map[l.parameter_key] = { on: true, effect: String(l.effect_per_ml) }
    return map
  })

  const metaFor = (key: string) => params.find((x) => x.key === key)
  const paused = !!p.pausedActive
  const pct = p.daily_target_ml > 0 ? Math.min(100, (p.todayMl / p.daily_target_ml) * 100) : 0
  const maxDaily = volume * 0.25

  async function dose() {
    const v = Number(amount.replace(',', '.'))
    if (Number.isNaN(v) || v <= 0 || dosing) return
    setDosing(true)
    try {
      const r = await api.addDosingEntry(p.id, { amount_ml: v })
      setJustDosed(r.deduplicated ? 'war schon erfasst' : `${fmtNum(v, 1)} ml erfasst ✓`)
      setTimeout(() => setJustDosed(''), 2500)
      onChanged()
    } finally {
      setDosing(false)
    }
  }

  async function setMode(v: number) {
    if ((p.auto_plan ? 1 : 0) === v) return
    await api.updateProduct(p.id, { auto_plan: v })
    onChanged()
  }

  async function removeEntry(id: number) {
    await api.deleteDosingEntry(id)
    onChanged()
  }

  async function save() {
    const linkArr = Object.entries(links)
      .filter(([, v]) => v.on)
      .map(([parameter_key, v]) => ({ parameter_key, effect_per_ml: Number(v.effect.replace(',', '.')) || 0 }))
    await api.updateProduct(p.id, {
      name,
      daily_target_ml: Number(target.replace(',', '.')) || 0,
      doses_per_day: Math.max(1, Number(dosesPerDay) || 1),
      paused_until: pausedUntil
        ? pausedUntil.length === 16
          ? new Date(pausedUntil).toISOString()
          : pausedUntil
        : null,
      links: linkArr
    })
    setEditing(false)
    onChanged()
  }

  async function remove() {
    if (!confirm(`"${p.name}" wirklich löschen?`)) return
    await api.deleteProduct(p.id)
    onChanged()
  }

  return (
    <div className="card dosing-card">
      <div className="row">
        <h2 style={{ margin: 0 }}>{p.name}</h2>
        {p.kind === 'additional' ? (
          <span className="badge">zusätzlich</span>
        ) : (
          <span className="badge info">verknüpft</span>
        )}
        {paused && <span className="badge low">pausiert bis {fmtPause(p.paused_until!)}</span>}
        <span className="spacer" />
        <span className="muted mono" style={{ fontSize: 12 }}>
          {p.daily_target_ml > 0
            ? `${fmtNum(p.todayMl, 1)} / ${fmtNum(p.daily_target_ml, 1)} ml heute`
            : `${fmtNum(p.todayMl, 1)} ml heute`}
        </span>
      </div>
      <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>
        {fmtNum(p.daily_target_ml, 1)} ml/Tag · {p.doses_per_day || 1}× täglich · Einzeldosis{' '}
        {fmtNum(p.perDose ?? p.daily_target_ml, 2)} ml
      </div>
      <div className="row" style={{ marginTop: 6 }}>
        <fieldset className="segmented small" aria-label="Manuell oder automatisch">
          <button type="button" aria-pressed={!p.auto_plan} onClick={() => setMode(0)}>
            Manuell
          </button>
          <button type="button" aria-pressed={!!p.auto_plan} onClick={() => setMode(1)}>
            Automatisch
          </button>
        </fieldset>
        <span className="muted" style={{ fontSize: 11 }}>
          {p.auto_plan
            ? 'Der Plan bucht fällige Dosen selbst ins Log.'
            : 'Einträge nur bei Klick auf „Dosis erfassen“.'}
        </span>
      </div>

      <div className="links">
        {p.links.map((l) => (
          <span key={l.parameter_key} className="badge info">
            {metaFor(l.parameter_key)?.short ?? l.parameter_key} · {fmtNum(l.effect_per_ml, 3)}{' '}
            {metaFor(l.parameter_key)?.unit}/ml
          </span>
        ))}
        {p.links.length === 0 && (
          <span className="muted" style={{ fontSize: 12 }}>
            keinem Messwert zugeordnet
          </span>
        )}
      </div>

      {p.daily_target_ml > maxDaily && (
        <div className="callout low" style={{ fontSize: 12, padding: '8px 10px', marginBottom: 8 }}>
          Tagesmenge über dem Ready2Reef-Maximum von {fmtNum(maxDaily, 1)} ml für {fmtNum(volume, 0)} l.
        </div>
      )}

      {suggestions.map((s) => (
        <div key={s.parameterKey} className={'callout ' + s.severity} style={{ marginBottom: 8 }}>
          <div className="row" style={{ marginBottom: 2 }}>
            <span style={{ fontWeight: 700 }}>
              {s.parameterLabel}: {s.severity === 'high' ? 'zu hoch' : 'zu niedrig'}
            </span>
            <span className="spacer" />
            {s.applied && <span className="badge ok">bereits übernommen</span>}
          </div>
          <div style={{ fontSize: 13 }}>{s.message}</div>
          {!s.applied && (
            <button type="button" className="btn primary small" style={{ marginTop: 8 }} onClick={() => onApply(s)}>
              Übernehmen
            </button>
          )}
          {s.pauseDays > 0 && (
            <div className="muted" style={{ fontSize: 11, marginTop: 4 }}>
              Die Pause gilt für die gesamte Komponente – auch für weitere enthaltene Wirkstoffe.
            </div>
          )}
        </div>
      ))}

      {p.daily_target_ml > 0 && (
        <div className="progress">
          <span style={{ width: pct + '%' }} />
        </div>
      )}
      <History data={p.history} />

      <div className="row" style={{ marginTop: 10 }}>
        <input
          className="input"
          style={{ width: 90 }}
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          inputMode="decimal"
          aria-label="Menge in ml"
        />
        <span className="muted" style={{ fontSize: 12 }}>
          ml
        </span>
        <button type="button" className="btn small primary" onClick={dose} disabled={dosing}>
          {dosing ? 'Speichere …' : 'Dosis erfassen'}
        </button>
        {justDosed && <span className="badge ok">{justDosed}</span>}
        <span className="spacer" />
        <button type="button" className="btn ghost small" onClick={() => setEditing(!editing)}>
          {editing ? 'Schließen' : 'Wirkung & Menge'}
        </button>
      </div>

      {p.recentEntries && p.recentEntries.length > 0 && (
        <div style={{ marginTop: 10 }}>
          <div className="muted" style={{ fontSize: 11, marginBottom: 4 }}>
            Letzte Dosen
          </div>
          {p.recentEntries.map((e) => (
            <div className="kv" key={e.id}>
              <span className="k">
                {new Date(e.dosed_at).toLocaleString('de-DE', {
                  day: '2-digit',
                  month: '2-digit',
                  hour: '2-digit',
                  minute: '2-digit'
                })}
              </span>
              <span className="mono">
                {fmtNum(e.amount_ml, 1)} ml
                <button
                  type="button"
                  className="btn ghost small danger"
                  style={{ marginLeft: 8, padding: '1px 6px' }}
                  onClick={() => removeEntry(e.id)}
                  aria-label="Eintrag löschen"
                >
                  ✕
                </button>
              </span>
            </div>
          ))}
        </div>
      )}

      {editing && (
        <div style={{ marginTop: 12, borderTop: '1px solid var(--border)', paddingTop: 12 }}>
          <div className="form-grid">
            <div className="field">
              <label htmlFor={`${uid}-name`}>Name</label>
              <input id={`${uid}-name`} className="input" value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor={`${uid}-target`}>Tagesmenge (ml)</label>
              <input
                id={`${uid}-target`}
                className="input"
                value={target}
                onChange={(e) => setTarget(e.target.value)}
                inputMode="decimal"
              />
            </div>
            <div className="field">
              <label htmlFor={`${uid}-paused`}>Pausiert bis</label>
              <input
                id={`${uid}-paused`}
                className="input"
                type="datetime-local"
                value={pausedUntil}
                onChange={(e) => setPausedUntil(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor={`${uid}-count`}>Dosen pro Tag</label>
              <input
                id={`${uid}-count`}
                className="input"
                value={dosesPerDay}
                onChange={(e) => setDosesPerDay(e.target.value)}
                inputMode="numeric"
              />
            </div>
          </div>
          <LinkEditor params={params} volume={volume} links={links} setLinks={setLinks} />
          <div className="row">
            <button type="button" className="btn primary small" onClick={save}>
              Speichern
            </button>
            <span className="spacer" />
            <button type="button" className="btn ghost small danger" onClick={remove}>
              Komponente löschen
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

function NewProduct({
  aquariumId,
  params,
  volume,
  onCreated
}: {
  aquariumId: number
  params: Parameter[]
  volume: number
  onCreated: () => void
}) {
  const [presetId, setPresetId] = useState('')
  const [name, setName] = useState('')
  const [kind, setKind] = useState<'linked' | 'additional'>('linked')
  const [target, setTarget] = useState('10')
  const [dosesPerDay, setDosesPerDay] = useState('1')
  const [autoPlan, setAutoPlan] = useState(true)
  const [links, setLinks] = useState<Record<string, { on: boolean; effect: string }>>({})
  const preset = PRODUCT_PRESETS.find((p) => p.id === presetId)

  function applyPreset(id: string) {
    setPresetId(id)
    const p = PRODUCT_PRESETS.find((x) => x.id === id)
    if (!p) return
    const s = presetFormState(p, volume)
    setName(s.name)
    setKind(s.kind)
    const next: Record<string, { on: boolean; effect: string }> = {}
    for (const l of s.links) next[l.parameter_key] = { on: true, effect: String(l.effect_per_ml) }
    setLinks(next)
    setTarget(s.dailyTargetMl == null ? '' : String(s.dailyTargetMl))
    setDosesPerDay('1')
  }

  async function create(e: React.FormEvent) {
    e.preventDefault()
    if (!name.trim()) return
    const linkArr = Object.entries(links)
      .filter(([, v]) => v.on)
      .map(([parameter_key, v]) => ({ parameter_key, effect_per_ml: Number(v.effect.replace(',', '.')) || 0 }))
    await api.createProduct({
      aquarium_id: aquariumId,
      name: name.trim(),
      kind,
      daily_target_ml: Number(target.replace(',', '.')) || 0,
      doses_per_day: Math.max(1, Number(dosesPerDay) || 1),
      auto_plan: autoPlan ? 1 : 0,
      links: linkArr
    })
    setPresetId('')
    setName('')
    setTarget('10')
    setLinks({})
    onCreated()
  }

  return (
    <form className="card" onSubmit={create}>
      <h2>Dosierung anlegen</h2>
      <div className="card-sub">Vorlage wählen oder eigene Komponente anlegen</div>
      <div className="field" style={{ marginBottom: 10 }}>
        <label htmlFor="product-preset">Produktvorlage</label>
        <select id="product-preset" className="input" value={presetId} onChange={(e) => applyPreset(e.target.value)}>
          <option value="">– ohne Vorlage –</option>
          {(['Fauna Marin', 'Sangokai'] as const).map((brand) => (
            <optgroup key={brand} label={brand}>
              {PRODUCT_PRESETS.filter((p) => p.brand === brand).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
        <span className="hint">
          {preset?.note ?? 'Bekannte Herstellerwerte werden für dieses Becken vorausgefüllt.'}
        </span>
      </div>
      <div className="form-grid">
        <div className="field">
          <label htmlFor="product-name">Name</label>
          <input
            id="product-name"
            className="input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="z. B. Ready2Reef"
          />
        </div>
        <div className="field">
          <label htmlFor="product-kind">Art</label>
          <select
            id="product-kind"
            className="input"
            value={kind}
            onChange={(e) => setKind(e.target.value as 'linked' | 'additional')}
          >
            <option value="linked">Verknüpft (wirkt auf Messwerte)</option>
            <option value="additional">Zusätzlich (kein Messwert)</option>
          </select>
        </div>
        <div className="field">
          <label htmlFor="product-target">Tagesmenge (ml)</label>
          <input
            id="product-target"
            className="input"
            value={target}
            onChange={(e) => setTarget(e.target.value)}
            inputMode="decimal"
          />
        </div>
        <div className="field">
          <label htmlFor="product-count">Dosen pro Tag</label>
          <input
            id="product-count"
            className="input"
            value={dosesPerDay}
            onChange={(e) => setDosesPerDay(e.target.value)}
            inputMode="numeric"
          />
          <span className="hint">
            Einzeldosis: {(() => {
              const t = Number(target.replace(',', '.')) || 0
              const n = Math.max(1, Number(dosesPerDay) || 1)
              return fmtNum(t / n, 2)
            })()} ml
          </span>
        </div>
        <div className="field">
          <span className="caption">Erfassung</span>
          <fieldset className="segmented" aria-label="Manuell oder automatisch">
            <button type="button" aria-pressed={!autoPlan} onClick={() => setAutoPlan(false)}>
              Manuell
            </button>
            <button type="button" aria-pressed={autoPlan} onClick={() => setAutoPlan(true)}>
              Automatisch
            </button>
          </fieldset>
          <span className="hint">
            {autoPlan
              ? 'Fällige Dosen werden automatisch ins Log gebucht.'
              : 'Gespeichert wird nur bei Klick auf „Dosis erfassen“.'}
          </span>
        </div>
      </div>
      {kind === 'linked' && <LinkEditor params={params} volume={volume} links={links} setLinks={setLinks} />}
      <button className="btn primary" type="submit">
        Anlegen
      </button>
    </form>
  )
}

export default function Dosing() {
  const { selectedId, calibrated } = useAquarium()
  const [ov, setOv] = useState<Overview | null>(null)
  const [params, setParams] = useState<Parameter[]>([])
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)

  const load = useCallback(async () => {
    if (!selectedId) return
    try {
      const [o, p] = await Promise.all([api.overview(selectedId, calibrated), api.parameters(selectedId)])
      setOv(o)
      setParams(p)
      setError('')
    } catch (e: any) {
      setError(e.message)
    }
  }, [selectedId, calibrated])

  useEffect(() => {
    load()
  }, [load])

  async function apply(s: Suggestion) {
    await api.applySuggestion(s.productId, { daily_target_ml: s.suggestedTarget, pauseDays: s.pauseDays })
    await load()
  }

  const exportUrl = selectedId ? `${window.location.origin}/api/aquariums/${selectedId}/dosing.json` : ''

  async function copyExportUrl() {
    try {
      await navigator.clipboard.writeText(exportUrl)
      setCopied(true)
      setTimeout(() => setCopied(false), 1600)
    } catch {
      // Ohne Clipboard-Recht bleibt die URL sichtbar und markierbar.
    }
  }

  if (!ov) return <div className="muted">Lade Dosierung …</div>
  const volume = ov.aquarium.volume_liters

  return (
    <>
      {error && <div className="error-banner">{error}</div>}
      <div className="page-head">
        <div>
          <h1>Dosierung</h1>
          <div className="sub">
            Komponenten, Tagesmengen und ihre Verknüpfung zu Messwerten · Becken {fmtNum(volume, 0)} l
            {calibrated ? ' · Anzeige kalibriert' : ''}
          </div>
        </div>
      </div>

      <div className="callout" style={{ marginBottom: 16 }}>
        Jede Komponente hat eine <strong>Tagesmenge</strong> und – wenn verknüpft – eine <strong>Wirkung je ml</strong>{' '}
        auf Messwerte. Daraus berechnet die App Anpassungsvorschläge, die direkt an der jeweiligen Karte erscheinen.
        Eigene Dosierungen (auch rein zusätzliche ohne Messwert-Bezug) legst du über „Dosierung anlegen" an.
      </div>

      <div className="grid grid-2">
        {ov.dosing.map((p) => (
          <ProductCard
            key={p.id}
            p={p}
            params={params}
            today={ov.today}
            volume={volume}
            onChanged={load}
            suggestions={ov.suggestions.filter((s) => s.productId === p.id)}
            onApply={apply}
          />
        ))}
        {selectedId && <NewProduct aquariumId={selectedId} params={params} volume={volume} onCreated={load} />}
      </div>

      <div className="card" style={{ marginTop: 16 }}>
        <h2>Dosierwerte als JSON</h2>
        <div className="card-sub">
          Nur lesend: Tagesmenge, Einzeldosis, Pausen-Status und Empfehlungen als JSON, etwa für Home Assistant.
        </div>
        <div className="row" style={{ marginTop: 10, gap: 8 }}>
          <code
            className="mono"
            style={{
              flex: 1,
              minWidth: 0,
              overflowX: 'auto',
              whiteSpace: 'nowrap',
              background: 'var(--surface-2)',
              border: '1px solid var(--border)',
              borderRadius: 10,
              padding: '8px 12px',
              fontSize: 12
            }}
          >
            {exportUrl}
          </code>
          <button type="button" className="btn small" onClick={copyExportUrl}>
            {copied ? 'Kopiert' : 'Kopieren'}
          </button>
        </div>
        <div className="muted" style={{ fontSize: 11, marginTop: 8 }}>
          Die App steuert keine Dosierpumpen. Sie stellt nur die berechneten Werte bereit.
        </div>
      </div>
    </>
  )
}
