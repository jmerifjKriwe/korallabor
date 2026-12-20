import assert from 'node:assert/strict'
import test from 'node:test'
import { localDay, localTime, validTime } from './clock.js'

test('validTime akzeptiert nur HH:MM mit führender Null', () => {
  assert.equal(validTime('00:00'), true)
  assert.equal(validTime('12:00'), true)
  assert.equal(validTime('23:59'), true)
  assert.equal(validTime('9:30'), false)
  assert.equal(validTime('24:00'), false)
  assert.equal(validTime('12:00:00'), false)
  assert.equal(validTime(''), false)
  assert.equal(validTime(null), false)
})

test('localDay und localTime nutzen lokale Komponenten', () => {
  const d = new Date(2026, 11, 20, 8, 5)
  assert.equal(localDay(d), '2026-12-20')
  assert.equal(localTime(d), '08:05')
})
