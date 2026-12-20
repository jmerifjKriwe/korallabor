import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test, { after } from 'node:test'

const dir = mkdtempSync(path.join(os.tmpdir(), 'korallabor-reminders-'))
process.env.KORALLABOR_DATA_DIR = dir

const { db } = await import('./db.js')
const { dueTodos } = await import('./reminders.js')
const { TODO_DUE_TIME, setSetting } = await import('./settings.js')

after(() => rmSync(dir, { recursive: true, force: true }))

const aq = db.prepare("INSERT INTO aquariums (name) VALUES ('Test')").run()
const insert = db.prepare('INSERT INTO todos (aquarium_id, title, next_due_at, due_time) VALUES (?, ?, ?, ?)')
insert.run(aq.lastInsertRowid, 'Heute 20:00', '2026-12-20', '20:00')
insert.run(aq.lastInsertRowid, 'Heute ohne Zeit', '2026-12-20', null)
insert.run(aq.lastInsertRowid, 'Gestern 20:00', '2026-12-19', '20:00')
insert.run(aq.lastInsertRowid, 'Morgen', '2026-12-21', null)

const now = (h, m) => new Date(2026, 11, 20, h, m)
const titles = (date) =>
  dueTodos(date)
    .map((t) => t.title)
    .sort()

test('dueTodos nutzt den Standard für Aufgaben ohne Uhrzeit', () => {
  setSetting(TODO_DUE_TIME, '08:30')
  assert.deepEqual(titles(now(8, 29)), ['Gestern 20:00'])
  assert.deepEqual(titles(now(8, 30)), ['Gestern 20:00', 'Heute ohne Zeit'])
})

test('dueTodos erinnert Aufgaben mit Uhrzeit erst ab ihrer Uhrzeit', () => {
  setSetting(TODO_DUE_TIME, '12:00')
  assert.ok(!titles(now(19, 59)).includes('Heute 20:00'))
  assert.ok(titles(now(20, 0)).includes('Heute 20:00'))
  assert.ok(!titles(now(20, 0)).includes('Morgen'))
})
