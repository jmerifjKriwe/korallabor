import { localDay, localTime } from './clock.js'

// Wiederholungslogik für Aufgaben. Alle Tage sind Kalendertage als 'YYYY-MM-DD'.
export const RHYTHMS = ['daily', 'weekly', 'biweekly', 'monthly']

const INTERVAL_DAYS = { daily: 1, weekly: 7, biweekly: 14 }
const DAY_MS = 864e5

const pad = (n) => String(n).padStart(2, '0')

export function daysInMonth(year, month) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate()
}

// Rechnet Monate immer vom gegebenen Tag aus und klemmt den Tag auf die
// Monatslänge - 31.01. + 2 Monate ist der 31.03., nicht der 02.04.
export function addMonths(day, months) {
  const [y, m, d] = day.split('-').map(Number)
  const total = y * 12 + (m - 1) + months
  const ty = Math.floor(total / 12)
  const tm = (((total % 12) + 12) % 12) + 1
  const td = Math.min(d, daysInMonth(ty, tm))
  return `${ty}-${pad(tm)}-${pad(td)}`
}

export function addInterval(day, rhythm, times = 1) {
  if (rhythm === 'monthly') return addMonths(day, times)
  const ms = Date.parse(day + 'T00:00:00Z') + (INTERVAL_DAYS[rhythm] ?? 0) * times * DAY_MS
  return new Date(ms).toISOString().slice(0, 10)
}

export function daysUntil(nextDue, today) {
  return Math.round((Date.parse(nextDue + 'T00:00:00Z') - Date.parse(today + 'T00:00:00Z')) / DAY_MS)
}

export function todoStatus(nextDue, today) {
  if (nextDue < today) return 'overdue'
  if (nextDue === today) return 'due'
  return 'pending'
}

export const effectiveTime = (dueTime, defaultTime) => dueTime || defaultTime

const dueStamp = (day, time) => `${day}T${time}`

// Fällig, sobald Datum + Uhrzeit erreicht sind - Vergleich über sortierbare Strings.
export function todoDueNow({ next_due_at, due_time }, defaultTime, now = new Date()) {
  return dueStamp(next_due_at, effectiveTime(due_time, defaultTime)) <= dueStamp(localDay(now), localTime(now))
}

// Kleinster Kalendertermin des Ankers, der strikt nach heute liegt.
export function nextFixedDue(anchor, rhythm, today) {
  let n = 0
  let next = anchor
  while (next <= today) {
    n += 1
    next = addInterval(anchor, rhythm, n)
  }
  return next
}

export function completeTodo(todo, today) {
  const next_due_at =
    todo.mode === 'fixed' && todo.anchor_at
      ? nextFixedDue(todo.anchor_at, todo.rhythm, today)
      : addInterval(today, todo.rhythm)
  return { next_due_at, last_done_at: today }
}
