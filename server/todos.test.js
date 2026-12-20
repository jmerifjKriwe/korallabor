import assert from 'node:assert/strict'
import test from 'node:test'
import { addInterval, completeTodo, daysUntil, effectiveTime, nextFixedDue, todoDueNow, todoStatus } from './todos.js'

test('addInterval rechnet Tage für täglich, wöchentlich, 2-wöchentlich', () => {
  assert.equal(addInterval('2026-12-19', 'daily'), '2026-12-20')
  assert.equal(addInterval('2026-12-31', 'daily'), '2027-01-01')
  assert.equal(addInterval('2026-12-19', 'weekly'), '2026-12-26')
  assert.equal(addInterval('2026-12-19', 'biweekly'), '2027-01-02')
})

test('addInterval klemmt Monatsende statt überzulaufen', () => {
  assert.equal(addInterval('2026-01-31', 'monthly'), '2026-02-28')
  assert.equal(addInterval('2028-01-31', 'monthly'), '2028-02-29')
  assert.equal(addInterval('2026-12-15', 'monthly'), '2027-01-15')
})

test('addInterval rechnet Monate immer vom Anker, nicht kumulativ', () => {
  assert.equal(addInterval('2026-01-31', 'monthly', 2), '2026-03-31')
  assert.equal(addInterval('2026-01-31', 'monthly', 13), '2027-02-28')
})

test('todoStatus und daysUntil nutzen denselben Tag', () => {
  assert.equal(todoStatus('2026-12-19', '2026-12-19'), 'due')
  assert.equal(todoStatus('2026-12-17', '2026-12-19'), 'overdue')
  assert.equal(todoStatus('2026-12-22', '2026-12-19'), 'pending')
  assert.equal(daysUntil('2026-12-19', '2026-12-19'), 0)
  assert.equal(daysUntil('2026-12-17', '2026-12-19'), -2)
  assert.equal(daysUntil('2026-12-22', '2026-12-19'), 3)
})

test('nextFixedDue liefert den nächsten Termin strikt nach heute', () => {
  // Anker: Sonntag, 06.12.2026
  assert.equal(nextFixedDue('2026-12-06', 'weekly', '2026-12-08'), '2026-12-13')
  assert.equal(nextFixedDue('2026-12-06', 'weekly', '2026-12-13'), '2026-12-20')
  assert.equal(nextFixedDue('2026-12-06', 'weekly', '2026-12-01'), '2026-12-06')
  assert.equal(nextFixedDue('2026-01-31', 'monthly', '2026-02-01'), '2026-02-28')
  assert.equal(nextFixedDue('2026-01-31', 'monthly', '2026-02-28'), '2026-03-31')
})

test('completeTodo setzt ab Erledigung heute + Rhythmus', () => {
  const todo = { rhythm: 'biweekly', mode: 'interval', anchor_at: null }
  assert.deepEqual(completeTodo(todo, '2026-12-19'), { next_due_at: '2027-01-02', last_done_at: '2026-12-19' })
})

test('completeTodo hält bei festem Termin den Kalenderrhythmus', () => {
  const todo = { rhythm: 'weekly', mode: 'fixed', anchor_at: '2026-12-06' }
  assert.equal(completeTodo(todo, '2026-12-19').next_due_at, '2026-12-20')
})

test('effectiveTime fällt auf den Standard zurück', () => {
  assert.equal(effectiveTime(null, '12:00'), '12:00')
  assert.equal(effectiveTime('20:00', '12:00'), '20:00')
  assert.equal(effectiveTime(null, '08:00'), '08:00')
})

test('todoDueNow vergleicht Datum und Uhrzeit in lokaler Zeit', () => {
  const vorher = new Date(2026, 11, 20, 11, 59)
  const punkt = new Date(2026, 11, 20, 12, 0)
  assert.equal(todoDueNow({ next_due_at: '2026-12-20', due_time: '12:00' }, '12:00', vorher), false)
  assert.equal(todoDueNow({ next_due_at: '2026-12-20', due_time: '12:00' }, '12:00', punkt), true)
  assert.equal(todoDueNow({ next_due_at: '2026-12-20', due_time: null }, '12:00', punkt), true)
  assert.equal(todoDueNow({ next_due_at: '2026-12-19', due_time: '20:00' }, '12:00', vorher), true)
  assert.equal(todoDueNow({ next_due_at: '2026-12-21', due_time: null }, '12:00', vorher), false)
})
