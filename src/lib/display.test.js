import assert from 'node:assert/strict'
import test from 'node:test'
import { isCorrected, shownValue } from './display.ts'

test('shownValue zeigt kalibriert nur, wenn ein Korrekturwert existiert', () => {
  assert.equal(shownValue({ value: 8.0, calibrated_value: 7.4 }, true), 7.4)
  assert.equal(shownValue({ value: 8.0, calibrated_value: null }, true), 8.0)
  assert.equal(shownValue({ value: 8.0, calibrated_value: 7.4 }, false), 8.0)
})

test('isCorrected erkennt gespeicherte Korrekturen', () => {
  assert.equal(isCorrected({ calibrated_value: 7.4 }), true)
  assert.equal(isCorrected({ calibrated_value: null }), false)
})
