import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildDosingExport } from './dosingExport.js'

const aquarium = { id: 1, name: 'Riffbecken', volume_liters: 240 }
const product = {
  id: 3,
  name: 'Balance KH',
  kind: 'linked',
  daily_target_ml: 4,
  doses_per_day: 2,
  perDose: 2,
  paused_until: null,
  auto_plan: 1,
  links: [{ product_id: 3, parameter_key: 'kh', effect_per_ml: 0.056 }]
}

test('exportiert Dosierwerte mit Empfehlung', () => {
  const out = buildDosingExport({
    aquarium,
    products: [product],
    suggestions: [
      {
        productId: 3,
        parameterKey: 'kh',
        severity: 'low',
        suggestedTarget: 4.6,
        pauseDays: 0,
        message: 'KH ist zu niedrig …'
      }
    ],
    generatedAt: '2026-12-20T10:00:00.000Z'
  })
  assert.equal(out.schema_version, 1)
  assert.equal(out.generated_at, '2026-12-20T10:00:00.000Z')
  assert.deepEqual(out.aquarium, { id: 1, name: 'Riffbecken', volume_liters: 240 })
  const [p] = out.products
  assert.equal(p.id, 3)
  assert.equal(p.name, 'Balance KH')
  assert.equal(p.daily_target_ml, 4)
  assert.equal(p.doses_per_day, 2)
  assert.equal(p.per_dose_ml, 2)
  assert.equal(p.auto_plan, true)
  assert.deepEqual(p.links, [{ parameter_key: 'kh', effect_per_ml: 0.056 }])
  assert.deepEqual(p.recommendations, [
    {
      parameter_key: 'kh',
      severity: 'low',
      suggested_target_ml: 4.6,
      pause_days: 0,
      doses_to_skip: 0,
      message: 'KH ist zu niedrig …'
    }
  ])
})

test('ohne Vorschlag bleibt recommendations leer', () => {
  const out = buildDosingExport({ aquarium, products: [product], suggestions: [], generatedAt: 'x' })
  assert.deepEqual(out.products[0].recommendations, [])
})

test('mehrere Empfehlungen eines Produkts bleiben erhalten', () => {
  const suggestions = [
    {
      productId: 3,
      parameterKey: 'kh',
      severity: 'high',
      suggestedTarget: 0,
      pauseDays: 2,
      dosesSkipped: 4,
      message: 'a'
    },
    { productId: 3, parameterKey: 'ca', severity: 'low', suggestedTarget: 5, pauseDays: 0, message: 'b' }
  ]
  const out = buildDosingExport({ aquarium, products: [product], suggestions, generatedAt: 'x' })
  assert.equal(out.products[0].recommendations.length, 2)
  assert.equal(out.products[0].recommendations[0].doses_to_skip, 4)
  assert.equal(out.products[0].recommendations[1].doses_to_skip, 0)
})

test('rundet Mengen auf zwei Nachkommastellen', () => {
  const out = buildDosingExport({
    aquarium,
    products: [{ ...product, daily_target_ml: 4.006, perDose: 2.003 }],
    suggestions: [],
    generatedAt: 'x'
  })
  assert.equal(out.products[0].daily_target_ml, 4.01)
  assert.equal(out.products[0].per_dose_ml, 2)
})
