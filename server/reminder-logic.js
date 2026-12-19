export const DAY_MS = 864e5

export function measurementDue({ reminderDays, lastAt, now = new Date() }) {
  const days = Number(reminderDays)
  if (!Number.isFinite(days) || days <= 0) return false
  if (!lastAt) return true
  const next = new Date(lastAt).getTime() + days * DAY_MS
  return next <= new Date(now).getTime()
}

export function daysSince(iso, now = new Date()) {
  if (!iso) return null
  return Math.floor((new Date(now).getTime() - new Date(iso).getTime()) / DAY_MS)
}

export function measurementBody({ name, lastAt, now = new Date() }) {
  const days = daysSince(lastAt, now)
  if (days == null) return `${name}: noch nie gemessen – Zeit für die erste Messung.`
  if (days <= 0) return `${name}: die letzte Messung ist heute fällig gewesen.`
  return `${name}: seit ${days} Tagen keine Messung mehr.`
}
