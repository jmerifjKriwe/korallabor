import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildSuggestions } from './suggest.js'

const catalogByKey = { kh: { short: 'KH', label: 'Karbonathärte', unit: '°dKH' } }
const corridorByParam = { kh: { corridor_min: 7, corridor_max: 9 } }
const base = {
  products: [{ id: 1, name: 'Ready2Reef 1', kind: 'linked', daily_target_ml: 12 }],
  linksByProduct: { 1: [{ product_id: 1, parameter_key: 'kh', effect_per_ml: 0.05 }] },
  corridorByParam,
  catalogByKey,
  today: '2026-12-19',
}

test('zu hoher Wert: reduziert die Dosierung und schlägt Pause vor', () => {
  const [s] = buildSuggestions({ ...base, lastByParam: { kh: { value: 9.6, measured_at: '2026-12-18T09:00:00Z' } } })
  assert.equal(s.severity, 'high')
  assert.equal(s.pauseDays, 1, '0,6 °dKH Überschuss bei 0,6 °dKH/Tag Wirkung = 1 Tag Pause')
  assert.equal(s.suggestedTarget, 0, '12 ml − 12 ml Reduktion')
  assert.match(s.message, /KH ist zu hoch/)
  assert.match(s.message, /Tag aussetzen/)
})

test('zu niedriger Wert: erhöht die Dosierung', () => {
  const [s] = buildSuggestions({ ...base, lastByParam: { kh: { value: 6.5, measured_at: '2026-12-18T09:00:00Z' } } })
  assert.equal(s.severity, 'low')
  assert.equal(s.pauseDays, 0)
  assert.equal(s.suggestedTarget, 22, '10 ml Fehlbetrag / 0,05 = +10 ml auf 12')
  assert.match(s.message, /KH ist zu niedrig/)
})

test('im Korridor: kein Vorschlag', () => {
  const list = buildSuggestions({ ...base, lastByParam: { kh: { value: 8, measured_at: '2026-12-18T09:00:00Z' } } })
  assert.equal(list.length, 0)
})

test('ohne Korridor oder ohne Messung: kein Vorschlag', () => {
  assert.equal(buildSuggestions({ ...base, lastByParam: {} }).length, 0)
  const noCorridor = { ...base, corridorByParam: { kh: { corridor_min: null, corridor_max: null } }, lastByParam: { kh: { value: 12, measured_at: '2026-12-18T09:00:00Z' } } }
  assert.equal(buildSuggestions(noCorridor).length, 0)
})

test('zusätzliche Komponenten erzeugen keine Vorschläge', () => {
  const products = [{ id: 2, name: 'Trace', kind: 'additional', daily_target_ml: 2 }]
  const list = buildSuggestions({ ...base, products, linksByProduct: { 2: [{ product_id: 2, parameter_key: 'kh', effect_per_ml: 0.01 }] }, lastByParam: { kh: { value: 9.9, measured_at: '2026-12-18T09:00:00Z' } } })
  assert.equal(list.length, 0)
})