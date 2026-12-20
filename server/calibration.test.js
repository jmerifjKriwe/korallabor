import assert from 'node:assert/strict'
import test from 'node:test'
import { coefficientsFor, correctedValue, correctionFor, median, pairSamples, resolveMethod } from './calibration.js'

const at = (day, time) => new Date(`${day}T${time}`).toISOString()
const m = (id, key, value, measured_at, source = 'manual', medium = 'tank', note = null) => ({
  id,
  parameter_key: key,
  value,
  measured_at,
  source,
  medium,
  note
})

test('median: ungerade, gerade, leer', () => {
  assert.equal(median([3, 1, 2]), 2)
  assert.equal(median([4, 1, 3, 2]), 2.5)
  assert.equal(median([]), null)
})

test('pairSamples paart gleichen lokalen Tag mit der zeitlich nächsten manuellen Messung', () => {
  const rows = [
    m(1, 'kh', 8.0, at('2026-12-04', '08:00')),
    m(2, 'kh', 8.2, at('2026-12-04', '18:00')),
    m(3, 'kh', 7.4, at('2026-12-04', '11:00'), 'lab'),
    m(4, 'kh', 9.9, at('2026-12-03', '08:00'))
  ]
  const pairs = pairSamples(rows, { from: '2026-09-20', to: '2026-12-20' }).kh
  assert.equal(pairs.length, 1)
  assert.equal(pairs[0].manual.id, 1)
  assert.equal(pairs[0].lab.value, 7.4)
})

test('pairSamples ignoriert Osmose und Nachweisgrenze', () => {
  const rows = [
    m(1, 'kh', 8.0, at('2026-12-04', '08:00')),
    m(2, 'kh', 7.4, at('2026-12-04', '11:00'), 'lab', 'osmosis'),
    m(3, 'kh', 0, at('2026-12-04', '11:00'), 'lab', 'tank', 'unter Nachweisgrenze')
  ]
  assert.deepEqual(pairSamples(rows, { from: '2026-12-04', to: '2026-12-04' }), {})
})

test('coefficientsFor liefert Median-Versatz und -Faktor', () => {
  const c = coefficientsFor([
    { manual: { value: 8.0 }, lab: { value: 7.4 } },
    { manual: { value: 8.2 }, lab: { value: 7.5 } },
    { manual: { value: 0 }, lab: { value: 0.01 } }
  ])
  assert.equal(Math.round(c.offset * 100) / 100, -0.6)
  assert.equal(c.pairsCount, 3)
})

test('resolveMethod: Automatik weicht auf den Faktor aus, wenn der Versatz negativ macht', () => {
  assert.equal(resolveMethod({ choice: 'auto', offset: -0.04, factor: 2, manualValues: [0.01, 0.05] }), 'factor')
  assert.equal(resolveMethod({ choice: 'auto', offset: -0.6, factor: 0.9, manualValues: [8, 9] }), 'offset')
  assert.equal(resolveMethod({ choice: 'off', offset: -0.6, factor: 0.9, manualValues: [8] }), 'off')
})

test('pairSamples ignoriert Laborwerte <= 0 auch ohne Nachweisgrenzen-Notiz', () => {
  const rows = [m(1, 'po4', 0.04, at('2026-12-04', '08:00')), m(2, 'po4', 0, at('2026-12-04', '11:00'), 'lab')]
  assert.deepEqual(pairSamples(rows, { from: '2026-12-04', to: '2026-12-04' }), {})
})

test('coefficientsFor nutzt weder Manual- noch Laborwert 0 fuer den Faktor', () => {
  const c = coefficientsFor([
    { manual: { value: 0 }, lab: { value: 0.01 } },
    { manual: { value: 8 }, lab: { value: 0 } },
    { manual: { value: 8 }, lab: { value: 7.4 } }
  ])
  assert.equal(Math.round(c.factor * 1000) / 1000, 0.925)
  assert.equal(c.pairsCount, 3)
})

test('pairSamples gruppiert nach lokalem Tag, nicht nach UTC-Datum', () => {
  const rows = [m(1, 'kh', 8.0, at('2026-12-04', '23:30')), m(2, 'kh', 7.4, at('2026-12-05', '00:30'), 'lab')]
  assert.deepEqual(pairSamples(rows, { from: '2026-12-01', to: '2026-12-31' }), {})
  const sameDay = [m(3, 'kh', 8.0, at('2026-12-05', '00:10')), m(4, 'kh', 7.4, at('2026-12-05', '00:30'), 'lab')]
  assert.equal(pairSamples(sameDay, { from: '2026-12-01', to: '2026-12-31' }).kh.length, 1)
})

test('correctedValue meldet Klemmen bei 0', () => {
  assert.deepEqual(correctedValue({ method: 'offset', offset: -0.04, value: 0.01 }), { value: 0, clamped: true })
  assert.deepEqual(correctedValue({ method: 'factor', factor: 2, value: 0.01 }), { value: 0.02, clamped: false })
  assert.deepEqual(correctedValue({ method: 'off', value: 1 }), { value: null, clamped: false })
})

test('correctionFor rechnet Versatz und Faktor', () => {
  assert.equal(Math.round(correctionFor({ method: 'offset', offset: -0.6, value: 8.2 }) * 10) / 10, 7.6)
  assert.equal(Math.round(correctionFor({ method: 'factor', factor: 0.925, value: 8 }) * 1000) / 1000, 7.4)
})
