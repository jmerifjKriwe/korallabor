const pad = (n) => String(n).padStart(2, '0')

export const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/

export const validTime = (value) => typeof value === 'string' && TIME_RE.test(value)

// Echter Kalendertag im Format YYYY-MM-DD - kein 31. Februar, kein 13. Monat.
export function validDay(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const d = new Date(`${value}T00:00:00`)
  if (Number.isNaN(d.getTime())) return false
  return localDay(d) === value
}

// Kalendertag und Uhrzeit in der Zeitzone des Servers - Referenz für Fälligkeiten.
export const localDay = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

export const localTime = (d = new Date()) => `${pad(d.getHours())}:${pad(d.getMinutes())}`
