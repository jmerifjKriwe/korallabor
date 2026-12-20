const pad = (n) => String(n).padStart(2, '0')

export const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/

export const validTime = (value) => typeof value === 'string' && TIME_RE.test(value)

// Kalendertag und Uhrzeit in der Zeitzone des Servers - Referenz für Fälligkeiten.
export const localDay = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

export const localTime = (d = new Date()) => `${pad(d.getHours())}:${pad(d.getMinutes())}`
