import { useEffect, useState } from 'react'
import { useAquarium } from '../App'
import { api } from '../api'
import type { DosingProduct, Overview, Parameter, Suggestion } from '../types'
import { fmtDate, fmtNum } from '../lib/format'
import { Bar, BarChart, ResponsiveContainer } from 'recharts'

function History({ data }: { data: { day: string; ml: number }[] }) {
  return (
    <div style={{ height: 54, marginTop: 8 }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data}>
          <Bar dataKey="ml" fill="#8ed5ff" fillOpacity={0.55} radius={[3, 3, 0, 0]} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}

function ProductCard({ p, params, today, onChanged }: { p: DosingProduct; params: Parameter[]; today: string; onChanged: () => void }) {
  const [amount, setAmount] = useState(String(p.daily_target_ml || 1))
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(p.name)
  const [target, setTarget] = useState(String(p.daily_target_ml))
  const [pausedUntil, setPausedUntil] = useState(p.paused_until ?? '')
  const [links, setLinks] = useState<Record<string, { on: boolean; effect: string }>>(() => {
    const map: Record<string, { on: boolean; effect: string }> = {}
    for (const l of p.links) map[l.parameter_key] = { on: true, effect: String(l.effect_per_ml) }
    return map
  })

  const metaFor = (key: string) => params.find((x) => x.key === key)
  const paused = !!p.paused_until && p.paused_until >= today
  const pct = p.daily_target_ml > 0 ? Math.min(100, (p.todayMl / p.daily_target_ml) * 100) : 0

  async function dose() {
    const v = Number(amount.replace(',', '.'))
    if (Number.isNaN(v) || v <= 0) return
    await api.addDosingEntry(p.id, { amount_ml: v })
    onChanged()
  }

  async function save() {
    const linkArr = Object.entries(links)
      .filter(([, v]) => v.on)
      .map(([parameter_key, v]) => ({ parameter_key, effect_per_ml: Number(v.effect.replace(',', '.')) || 0 }))
    await api.updateProduct(p.id, {
      name,
      daily_target_ml: Number(target.replace(',', '.')) || 0,
      paused_until: pausedUntil || null,
      links: linkArr,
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
        {p.kind === 'additional'
          ? <span className="badge">zusätzlich</span>
          : <span className="badge info">verknüpft</span>}
        {paused && <span className="badge low">pausiert bis {fmtDate(p.paused_until! + 'T00:00:00')}</span>}
        <span className="spacer" />
        <span className="muted mono" style={{ fontSize: 12 }}>{fmtNum(p.todayMl, 1)} / {fmtNum(p.daily_target_ml, 1)} ml heute</span>
      </div>

      <div className="links">
        {p.links.map((l) => (
          <span key={l.parameter_key} className="badge info">
            {metaFor(l.parameter_key)?.short ?? l.parameter_key} · {fmtNum(l.effect_per_ml, 3)} {metaFor(l.parameter_key)?.unit}/ml
          </span>
        ))}
        {p.links.length === 0 && <span className="muted" style={{ fontSize: 12 }}>keinem Messwert zugeordnet</span>}
      </div>

      <div className="progress"><span style={{ width: pct + '%' }} /></div>
      <History data={p.history} />

      <div className="row" style={{ marginTop: 10 }}>
        <input className="input" style={{ width: 90 }} value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" aria-label="Menge in ml" />
        <span className="muted" style={{ fontSize: 12 }}>ml</span>
        <button className="btn small primary" onClick={dose}>Dosis erfassen</button>
        <span className="spacer" />
        <button className="btn ghost small" onClick={() => setEditing(!editing)}>{editing ? 'Schließen' : 'Bearbeiten'}</button>
      </div>

      {editing && (
        <div style={{ marginTop: 12, borderTop: '1px solid var(--border)', paddingTop: 12 }}>
          <div className="form-grid">
            <div className="field">
              <label>Name</label>
              <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div className="field">
              <label>Tagesmenge (ml)</label>
              <input className="input" value={target} onChange={(e) => setTarget(e.target.value)} inputMode="decimal" />
            </div>
            <div className="field">
              <label>Pausiert bis</label>
              <input className="input" type="date" value={pausedUntil} onChange={(e) => setPausedUntil(e.target.value)} />
            </div>
          </div>
          <div className="field">
            <label>Verknüpfte Messwerte &amp; Wirkung je ml</label>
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
                </div>
              )
            })}
          </div>
          <div className="row">
            <button className="btn primary small" onClick={save}>Speichern</button>
            <span className="spacer" />
            <button className="btn ghost small danger" onClick={remove}>Komponente löschen</button>
          </div>
        </div>
      )}
    </div>
  )
}

function NewProduct({ aquariumId, params, onCreated }: { aquariumId: number; params: Parameter[]; onCreated: () => void }) {
  const [name, setName] = useState('')
  const [kind, setKind] = useState<'linked' | 'additional'>('linked')
  const [target, setTarget] = useState('10')
  const [links, setLinks] = useState<Record<string, { on: boolean; effect: string }>>({})

  async function create(e: React.FormEvent) {
    e.preventDefault()
    if (!name.trim()) return
    const linkArr = Object.entries(links)
      .filter(([, v]) => v.on)
      .map(([parameter_key, v]) => ({ parameter_key, effect_per_ml: Number(v.effect.replace(',', '.')) || 0 }))
    await api.createProduct({ aquarium_id: aquariumId, name: name.trim(), kind, daily_target_ml: Number(target.replace(',', '.')) || 0, links: linkArr })
    setName('')
    setLinks({})
    onCreated()
  }

  return (
    <form className="card" onSubmit={create}>
      <h2>Dosierung hinzufügen</h2>
      <div className="card-sub">neue Komponente für dieses Aquarium</div>
      <div className="form-grid">
        <div className="field">
          <label>Name</label>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="z. B. Ready2Reef 1" />
        </div>
        <div className="field">
          <label>Art</label>
          <select className="input" value={kind} onChange={(e) => setKind(e.target.value as 'linked' | 'additional')}>
            <option value="linked">Verknüpft (wirkt auf Messwerte)</option>
            <option value="additional">Zusätzlich (kein Messwert)</option>
          </select>
        </div>
        <div className="field">
          <label>Tagesmenge (ml)</label>
          <input className="input" value={target} onChange={(e) => setTarget(e.target.value)} inputMode="decimal" />
        </div>
      </div>
      {kind === 'linked' && (
        <div className="field">
          <label>Verknüpfte Messwerte &amp; Wirkung je ml</label>
          {params.map((x) => {
            const st = links[x.key] ?? { on: false, effect: '' }
            return (
              <div className="row" key={x.key} style={{ marginBottom: 6 }}>
                <label className="row" style={{ gap: 6, width: 190 }}>
                  <input type="checkbox" checked={st.on} onChange={(e) => setLinks({ ...links, [x.key]: { ...st, on: e.target.checked } })} />
                  {x.short} · {x.label}
                </label>
                <input
                  className="input" style={{ width: 120 }} placeholder={`${x.unit}/ml`} value={st.effect} disabled={!st.on}
                  onChange={(e) => setLinks({ ...links, [x.key]: { ...st, effect: e.target.value } })} inputMode="decimal"
                />
              </div>
            )
          })}
        </div>
      )}
      <button className="btn primary" type="submit">Anlegen</button>
    </form>
  )
}

export default function Dosing() {
  const { selectedId } = useAquarium()
  const [ov, setOv] = useState<Overview | null>(null)
  const [params, setParams] = useState<Parameter[]>([])
  const [error, setError] = useState('')

  async function load() {
    if (!selectedId) return
    try {
      const [o, p] = await Promise.all([api.overview(selectedId), api.parameters(selectedId)])
      setOv(o)
      setParams(p)
      setError('')
    } catch (e: any) {
      setError(e.message)
    }
  }

  useEffect(() => { load() }, [selectedId])

  async function apply(s: Suggestion) {
    await api.applySuggestion(s.productId, { daily_target_ml: s.suggestedTarget, pauseDays: s.pauseDays })
    await load()
  }

  if (!ov) return <div className="muted">Lade Dosierung …</div>

  return (
    <>
      {error && <div className="error-banner">{error}</div>}
      <div className="page-head">
        <div>
          <h1>Dosierung</h1>
          <div className="sub">Komponenten, Tagesmengen und ihre Verknüpfung zu Messwerten</div>
        </div>
      </div>

      {ov.suggestions.length > 0 && (
        <div className="card" style={{ marginBottom: 16 }}>
          <h2>Vorschläge</h2>
          <div className="card-sub">automatisch aus der letzten Messung abgeleitet</div>
          <div className="grid grid-2">
            {ov.suggestions.map((s) => (
              <div key={s.productId + s.parameterKey} className={'callout ' + s.severity}>
                <div style={{ fontWeight: 700, marginBottom: 4 }}>{s.parameterLabel}: {s.severity === 'high' ? 'zu hoch' : 'zu niedrig'}</div>
                <div>{s.message}</div>
                <div className="row" style={{ marginTop: 10 }}>
                  <button className="btn primary small" onClick={() => apply(s)}>Übernehmen</button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="grid grid-2">
        {ov.dosing.map((p) => <ProductCard key={p.id} p={p} params={params} today={ov.today} onChanged={load} />)}
        {selectedId && <NewProduct aquariumId={selectedId} params={params} onCreated={load} />}
      </div>
    </>
  )
}