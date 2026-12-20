import assert from 'node:assert/strict'
import { test } from 'node:test'
import { computeRelations, RELATIONS, relationSeries } from './relations.js'

const close = (a, b) => Math.abs(a - b) < 1e-6
// Referenzwerte der Fauna-Marin-Share-Seite 261159
const share = {
  ca: 445,
  mg: 1262,
  sr: 8.52,
  k: 425,
  b: 5.62,
  cl: 19496.39,
  so4: 2711.38,
  s: 905,
  br: 66.1,
  f: 1.06,
  i: 0.0727,
  no3: 11.43,
  po4: 0.039,
  po4g: 0.11559,
  kh: 7.3,
  sal: 35.362
}

test('computeRelations: FM-Share 261159 ergibt die Referenzrelationen', () => {
  const r = computeRelations(share)
  assert.ok(close(r.rel_mg_ca.value, 2.835955056))
  assert.ok(close(r.rel_ca_sr.value, 52.230046949))
  assert.ok(close(r.rel_cl_so4.value, 7.19057823))
  assert.ok(close(r.rel_br_f.value, 62.358490566))
  assert.ok(close(r.rel_f_i.value, 14.580467675))
  assert.ok(close(r.rel_no3_po4.value, 293.076923077))
  assert.ok(close(r.rel_po4_i.value, 1.589958732))
  assert.ok(close(r.rel_po4_kh.value, 0.015834247))
  assert.ok(close(r.rel_ca_psu.value, 12.584129861))
})

test('computeRelations: fehlende Eingänge werden gemeldet, Nullteiler zählt als fehlend', () => {
  const r = computeRelations({ mg: 1262, i: 0 })
  assert.deepEqual(r.rel_mg_ca, { missing: ['ca'] })
  assert.deepEqual(r.rel_f_i, { missing: ['f'] })
  assert.equal(r.rel_br_f, undefined, 'ohne jeden Eingang gar kein Eintrag')
  assert.deepEqual(computeRelations({ f: 1, i: 0 }).rel_f_i, { missing: ['i'] })
})

test('relationSeries: nur geschlossene Messserien zählen', () => {
  const rel = RELATIONS.find((r) => r.key === 'rel_mg_ca')
  const rows = [
    { parameter_key: 'mg', value: 1200, measured_at: '2026-12-01T09:00:00.000Z' },
    { parameter_key: 'ca', value: 400, measured_at: '2026-12-01T09:00:00.000Z' },
    { parameter_key: 'mg', value: 1300, measured_at: '2026-12-10T09:00:00.000Z' }
  ]
  assert.deepEqual(relationSeries(rel, rows), [{ measured_at: '2026-12-01T09:00:00.000Z', value: 3 }])
})

test('RELATIONS: eindeutige Keys und schlüssige Korridore', () => {
  const keys = RELATIONS.map((r) => r.key)
  assert.equal(new Set(keys).size, keys.length)
  for (const r of RELATIONS) {
    assert.ok(r.url.startsWith('https://www.faunamarin.de/wissensdatenbank/'), r.key)
    if (!r.corridor) continue
    assert.ok(r.corridor.acceptMin <= r.corridor.min, r.key)
    assert.ok(r.corridor.min < r.corridor.max, r.key)
    assert.ok(r.corridor.acceptMax >= r.corridor.max, r.key)
  }
})
