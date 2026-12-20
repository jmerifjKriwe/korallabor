import { db } from './db.js'

export const TODO_DUE_TIME = 'todo_due_time'
export const TODO_DUE_TIME_DEFAULT = '12:00'

export function getSetting(key, fallback = null) {
  return db.prepare('SELECT value FROM settings WHERE key = ?').get(key)?.value ?? fallback
}

export function setSetting(key, value) {
  db.prepare(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
  ).run(key, value)
}

export const todoDueTimeDefault = () => getSetting(TODO_DUE_TIME, TODO_DUE_TIME_DEFAULT)

export const CALIBRATION_DEFAULT = 'calibration_default'
export const CALIBRATION_DEFAULT_VALUE = 'original'
export const calibrationDefault = () => getSetting(CALIBRATION_DEFAULT, CALIBRATION_DEFAULT_VALUE)
