import { localDay } from './clock.js'
import { db } from './db.js'
import { sendPush } from './push.js'
import { measurementBody, measurementDue } from './reminder-logic.js'
import { todoDueTimeDefault } from './settings.js'
import { todoDueNow } from './todos.js'

const CHECK_EVERY_MS = 15 * 60 * 1000

function alreadySent(topic, subject, day) {
  return !!db.prepare('SELECT 1 FROM push_log WHERE topic = ? AND subject = ? AND day = ?').get(topic, subject, day)
}

function markSent(topic, subject, day) {
  db.prepare('INSERT OR IGNORE INTO push_log (topic, subject, day, sent_at) VALUES (?, ?, ?, ?)').run(
    topic,
    subject,
    day,
    new Date().toISOString()
  )
}

// Todo-Erinnerungen: liest generisch (Fälligkeit als Tag + optionale Uhrzeit,
// Titel) und schließt Fertiges aus, sofern die üblichen Spalten dafür vorhanden
// sind.
export function dueTodos(now = new Date()) {
  const table = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'todos'").get()
  if (!table) return []
  const columns = db
    .prepare('PRAGMA table_info(todos)')
    .all()
    .map((c) => c.name)
  if (!columns.includes('next_due_at') || !columns.includes('title')) return []
  const filters = ['next_due_at IS NOT NULL']
  if (columns.includes('done')) filters.push('(done IS NULL OR done = 0)')
  if (columns.includes('completed_at')) filters.push('completed_at IS NULL')
  if (columns.includes('archived')) filters.push('(archived IS NULL OR archived = 0)')
  const defaultTime = todoDueTimeDefault()
  return db
    .prepare(`SELECT * FROM todos WHERE ${filters.join(' AND ')}`)
    .all()
    .filter((t) => todoDueNow(t, defaultTime, now))
}

export async function runReminders(now = new Date()) {
  const day = localDay(now)
  let sent = 0

  const aquariums = db.prepare('SELECT id, name, reminder_days FROM aquariums').all()
  for (const aq of aquariums) {
    const last =
      db
        .prepare("SELECT MAX(measured_at) AS last FROM measurements WHERE aquarium_id = ? AND medium = 'tank'")
        .get(aq.id)?.last ?? null
    if (!measurementDue({ reminderDays: aq.reminder_days, lastAt: last, now })) continue
    if (alreadySent('measurements', String(aq.id), day)) continue
    const res = await sendPush({
      topic: 'measurements',
      title: 'Messung fällig',
      body: measurementBody({ name: aq.name, lastAt: last, now }),
      url: '/messung/neu',
      tag: `messung-${aq.id}`
    })
    if (res.sent > 0) {
      markSent('measurements', String(aq.id), day)
      sent += res.sent
    }
  }

  for (const todo of dueTodos(now)) {
    if (alreadySent('todos', String(todo.id), day)) continue
    const res = await sendPush({
      topic: 'todos',
      title: 'Todo fällig',
      body: todo.title,
      url: '/aufgaben',
      tag: `todo-${todo.id}`
    })
    if (res.sent > 0) {
      markSent('todos', String(todo.id), day)
      sent += res.sent
    }
  }

  return sent
}

export function startReminderScheduler(log = console) {
  const tick = () =>
    runReminders()
      .then((n) => {
        if (n > 0) log.log(`Push: ${n} Benachrichtigung(en) gesendet`)
      })
      .catch((err) => log.error('Push-Prüfung fehlgeschlagen:', err))
  tick()
  const timer = setInterval(tick, CHECK_EVERY_MS)
  timer.unref?.()
  return timer
}
