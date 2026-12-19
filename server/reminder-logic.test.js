import { test } from 'node:test'
import assert from 'node:assert/strict'
import { measurementDue, daysSince, measurementBody } from './reminder-logic.js'

const now = new Date('2026-12-19T12:00:00Z')

test('Messung fällig, wenn noch nie gemessen wurde', () => {
  assert.equal(measurementDue({ reminderDays: 7, lastAt: null, now }), true)
})

test('Messung nicht fällig innerhalb des Intervalls', () => {
  assert.equal(measurementDue({ reminderDays: 7, lastAt: '2026-12-15T09:00:00Z', now }), false)
})

test('Messung fällig nach Ablauf des Intervalls', () => {
  assert.equal(measurementDue({ reminderDays: 7, lastAt: '2026-12-11T09:00:00Z', now }), true)
})

test('Erinnerung 0 bedeutet aus', () => {
  assert.equal(measurementDue({ reminderDays: 0, lastAt: null, now }), false)
})

test('Tage seit der letzten Messung', () => {
  assert.equal(daysSince('2026-12-10T12:00:00Z', now), 9)
  assert.equal(daysSince(null, now), null)
})

test('Text nennt Aquarium und Tage', () => {
  assert.match(measurementBody({ name: 'Riff', lastAt: '2026-12-10T12:00:00Z', now }), /Riff: seit 9 Tagen/)
  assert.match(measurementBody({ name: 'Riff', lastAt: null, now }), /noch nie gemessen/)
})
