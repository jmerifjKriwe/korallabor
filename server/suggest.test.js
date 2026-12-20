import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildSuggestions } from './suggest.js'

const catalogByKey = { kh: { short: 'KH', label: 'Karbonathärte', unit: '°dKH' } }
const corridorByParam = { kh: { corridor_min: 7, corridor_max: 9 } }
const base = {
  products: [{ id: 1, name: 'Ready2Reef 1', kind: 'linked', daily_target_ml: 12 }],
  linksByProduct: { 1: [{ product_id: 1, parameter_key: 'kh', effect_per_ml: 0.05 }] },
  corridorByParam,
  catalogByKey,
  today: '2026-12-19'
}

test('zu hoch ohne Historie: Faustregel mit Pause', () => {
  const [s] = buildSuggestions({ ...base, lastByParam: { kh: { value: 9.6, measured_at: '2026-12-18T09:00:00Z' } } })
  assert.equal(s.severity, 'high')
  assert.equal(s.pauseDays, 2.67)
  assert.equal(s.suggestedTarget, 0)
  assert.match(s.message, /KH ist zu hoch/)
  assert.match(s.message, /pausieren/)
  assert.match(s.message, /nicht weiterdosieren/)
  assert.equal(s.applied, false)
})

test('zu hoch mit Historie: Verbrauch geschätzt, danach sinnvolle Dosiermenge', () => {
  // 12 ml/Tag × 0,05 = 0,6 °dKH/Tag dosiert; KH stieg in 7 Tagen 7,8 → 8,5 (+0,1/Tag)
  // ⇒ Verbrauch ≈ 0,5 °dKH/Tag ⇒ neue Tagesdosis ≈ 10 ml, Pause bis Optimum 7,25: 1,25 / 0,5 = 2,5 Tage
  const historyByParam = {
    kh: [
      { value: 7.8, measured_at: '2026-12-12T09:00:00Z' },
      { value: 8.5, measured_at: '2026-12-19T09:00:00Z' }
    ]
  }
  const [s] = buildSuggestions({
    ...base,
    corridorByParam: { kh: { corridor_min: 6.5, corridor_max: 8 } },
    lastByParam: { kh: { value: 8.5, measured_at: '2026-12-19T09:00:00Z' } },
    historyByParam,
    entriesByProduct: { 1: [] }
  })
  assert.equal(s.suggestedTarget, 10)
  assert.equal(s.pauseDays, 2.5)
  assert.match(s.message, /10 ml\/Tag/)
  assert.match(s.message, /Schätzung/)
})

test('bereits übernommener Vorschlag wird markiert', () => {
  // stabile Werte bei 10 ml/Tag ⇒ geschätzter Verbrauch 0,5 °dKH/Tag ⇒ Vorschlag 10 ml = bereits gesetzt
  const historyByParam = {
    kh: [
      { value: 8.5, measured_at: '2026-12-12T09:00:00Z' },
      { value: 8.5, measured_at: '2026-12-19T09:00:00Z' }
    ]
  }
  const products = [{ id: 1, name: 'Ready2Reef 1', kind: 'linked', daily_target_ml: 10, paused_until: '2026-12-21' }]
  const [s] = buildSuggestions({
    ...base,
    products,
    corridorByParam: { kh: { corridor_min: 6.5, corridor_max: 8 } },
    lastByParam: { kh: { value: 8.5, measured_at: '2026-12-19T09:00:00Z' } },
    historyByParam,
    entriesByProduct: { 1: [] }
  })
  assert.equal(s.applied, true)
})

test('fraktionale Pause: halber Tag bei 24 Dosen', () => {
  // Verbrauch 0,6 °dKH/Tag, Überschuss 0,3 °dKH ⇒ 0,5 Tage = 12 Stunden = 12 Dosen
  const historyByParam = {
    kh: [
      { value: 8.5, measured_at: '2026-12-12T09:00:00Z' },
      { value: 8.5, measured_at: '2026-12-19T09:00:00Z' }
    ]
  }
  const products = [{ id: 1, name: 'Ready2Reef 1', kind: 'linked', daily_target_ml: 12, doses_per_day: 24 }]
  const [s] = buildSuggestions({
    ...base,
    products,
    corridorByParam: { kh: { corridor_min: 8, corridor_max: 8.4 } },
    lastByParam: { kh: { value: 8.5, measured_at: '2026-12-19T09:00:00Z' } },
    historyByParam,
    entriesByProduct: { 1: [] }
  })
  assert.equal(s.pauseDays, 0.5)
  assert.equal(s.dosesSkipped, 12)
  assert.match(s.message, /12 Stunden pausieren/)
  assert.match(s.message, /≈ 12 Dosen/)
})

test('zu niedrig: erhöht die Dosierung', () => {
  const [s] = buildSuggestions({ ...base, lastByParam: { kh: { value: 6.5, measured_at: '2026-12-18T09:00:00Z' } } })
  assert.equal(s.severity, 'low')
  assert.equal(s.pauseDays, 0)
  assert.equal(s.suggestedTarget, 42)
  assert.match(s.message, /KH ist zu niedrig/)
})

test('im Korridor: kein Vorschlag', () => {
  const list = buildSuggestions({ ...base, lastByParam: { kh: { value: 8, measured_at: '2026-12-18T09:00:00Z' } } })
  assert.equal(list.length, 0)
})

test('ohne Korridor oder ohne Messung: kein Vorschlag', () => {
  assert.equal(buildSuggestions({ ...base, lastByParam: {} }).length, 0)
  const noCorridor = {
    ...base,
    corridorByParam: { kh: { corridor_min: null, corridor_max: null } },
    lastByParam: { kh: { value: 12, measured_at: '2026-12-18T09:00:00Z' } }
  }
  assert.equal(buildSuggestions(noCorridor).length, 0)
})

test('zusätzliche Komponenten erzeugen keine Vorschläge', () => {
  const products = [{ id: 2, name: 'Trace', kind: 'additional', daily_target_ml: 2 }]
  const list = buildSuggestions({
    ...base,
    products,
    linksByProduct: { 2: [{ product_id: 2, parameter_key: 'kh', effect_per_ml: 0.01 }] },
    lastByParam: { kh: { value: 9.9, measured_at: '2026-12-18T09:00:00Z' } }
  })
  assert.equal(list.length, 0)
})
