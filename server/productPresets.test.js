// Testet das Frontend-Vorlagenmodul aus src/lib; Node führt .ts direkt aus (Type Stripping).

import assert from 'node:assert/strict'
import test from 'node:test'
import { PRODUCT_PRESETS, presetDailyMl, presetFormState, presetLinksForVolume } from '../src/lib/productPresets.ts'

const byId = (id) => PRODUCT_PRESETS.find((p) => p.id === id)

test('Wirkung je ml wird vom 100-l-Wert auf das Beckenvolumen umgerechnet', () => {
  assert.deepEqual(presetLinksForVolume(byId('fm-elementals-kh'), 100), [{ parameter_key: 'kh', effect_per_ml: 0.05 }])
  assert.deepEqual(presetLinksForVolume(byId('fm-elementals-kh'), 240), [
    { parameter_key: 'kh', effect_per_ml: 0.0208 }
  ])
})

test('ohne Volumen gibt es keine Wirkung', () => {
  assert.deepEqual(presetLinksForVolume(byId('fm-ready2reef'), 0), [])
  assert.equal(presetDailyMl(byId('fm-ready2reef'), 0), null)
})

test('Tagesmenge wird skaliert, fehlt ohne Herstellerangabe', () => {
  assert.equal(presetDailyMl(byId('fm-ready2reef'), 240), 12)
  assert.equal(presetDailyMl(byId('sk-balance-kh'), 240), null)
})

test('Vorlagen-Zustand ersetzt Links vollständig und leert fehlende Tagesmengen', () => {
  const balanceKh = presetFormState(byId('sk-balance-kh'), 240)
  assert.equal(balanceKh.name, 'Balance KH')
  assert.equal(balanceKh.kind, 'linked')
  assert.deepEqual(balanceKh.links, [{ parameter_key: 'kh', effect_per_ml: 0.0104 }])
  assert.equal(balanceKh.dailyTargetMl, null)

  const organic = presetFormState(byId('fm-organic'), 240)
  assert.equal(organic.kind, 'additional')
  assert.deepEqual(organic.links, [])
  assert.equal(organic.dailyTargetMl, 2.4)
})

test('Flaschen ohne veröffentlichte Werte bleiben zusätzlich ohne Links', () => {
  for (const id of ['fm-organic', 'fm-amin', 'fm-min-s', 'sk-basis-1', 'sk-nrg-1', 'sk-basis-3']) {
    const p = byId(id)
    assert.equal(p.kind, 'additional', id)
    assert.deepEqual(p.links, [], id)
  }
})

test('IDs sind eindeutig, Wirkungen nutzen bekannte Messwerte', () => {
  const ids = new Set()
  const known = new Set(['kh', 'ca', 'sr', 'po4'])
  for (const p of PRODUCT_PRESETS) {
    assert.ok(!ids.has(p.id), p.id)
    ids.add(p.id)
    for (const l of p.links) assert.ok(known.has(l.parameter_key), `${p.id}: ${l.parameter_key}`)
  }
})
