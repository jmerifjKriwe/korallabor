export const fmtNum = (n: number | null | undefined, digits = 2) =>
  n == null || Number.isNaN(n) ? '–' : n.toLocaleString('de-DE', { maximumFractionDigits: digits })

export const fmtDate = (iso: string) =>
  new Date(iso).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' })

export const fmtDateTime = (iso: string) =>
  new Date(iso).toLocaleString('de-DE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  })

export const fmtShortDate = (iso: string) =>
  new Date(iso).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' })

export function fmtRelative(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime()
  if (diff < 0) return 'gerade eben'
  const min = Math.round(diff / 60000)
  if (min < 1) return 'gerade eben'
  if (min < 60) return `vor ${min} Min.`
  const h = Math.round(min / 60)
  if (h < 24) return `vor ${h} Std.`
  const d = Math.round(h / 24)
  return d === 1 ? 'gestern' : `vor ${d} Tagen`
}

export function toLocalInput(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export type Status = 'ok' | 'warn' | 'low' | 'high' | 'unknown'

export function corridorStatus(
  value: number | null | undefined,
  min: number | null | undefined,
  max: number | null | undefined,
  acceptMin?: number | null,
  acceptMax?: number | null
): Status {
  if (value == null || (min == null && max == null)) return 'unknown'
  if ((min == null || value >= min) && (max == null || value <= max)) return 'ok'
  if (acceptMin != null && value < acceptMin) return 'low'
  if (acceptMax != null && value > acceptMax) return 'high'
  return value > (max ?? Number.POSITIVE_INFINITY) ? 'warn' : value < (min ?? Number.NEGATIVE_INFINITY) ? 'warn' : 'ok'
}

export const statusLabel: Record<Status, string> = {
  ok: 'im Korridor',
  warn: 'grenzwertig',
  low: 'zu niedrig',
  high: 'zu hoch',
  unknown: '–'
}
export const fmtPause = (s: string) => (s.length === 10 ? fmtDate(s + 'T00:00:00') : fmtDateTime(s))

// Kalendertag in der Browser-Zeitzone; der Server rechnet in seiner eigenen Zeitzone.
export const dayStr = (d = new Date()) => {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export const fmtDay = (day: string) => day.split('-').reverse().join('.')

export function fmtDaysUntil(n: number): string {
  if (n === 0) return 'heute fällig'
  if (n === -1) return 'überfällig seit 1 Tag'
  if (n < 0) return `überfällig seit ${-n} Tagen`
  if (n === 1) return 'morgen fällig'
  return `in ${n} Tagen`
}
