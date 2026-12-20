import { localDay } from './clock.js'

export function localDayOf(iso) {
  return localDay(new Date(iso))
}

export function median(values) {
  const list = (values || []).filter((v) => Number.isFinite(v)).sort((a, b) => a - b)
  if (list.length === 0) return null
  const mid = Math.floor(list.length / 2)
  return list.length % 2 ? list[mid] : (list[mid - 1] + list[mid]) / 2
}

// Paart je Parameter jede Laborzeile mit der manuellen Messung desselben
// lokalen Kalendertags, die zeitlich am nächsten an der Probenentnahme liegt.
export function pairSamples(measurements, { from, to } = {}) {
  const inRange = (iso) => {
    const day = localDayOf(iso)
    return (!from || day >= from) && (!to || day <= to)
  }
  const manualByKeyDay = {}
  const labByKey = {}
  for (const row of measurements || []) {
    if (row.medium !== 'tank' || !inRange(row.measured_at)) continue
    if (!Number.isFinite(row.value)) continue
    if (row.source === 'lab') {
      // 0 oder negativ heißt beim Labor: nicht nachweisbar - taugt nicht als Paar.
      if (row.note === 'unter Nachweisgrenze' || !(row.value > 0)) continue
      if (!labByKey[row.parameter_key]) labByKey[row.parameter_key] = []
      labByKey[row.parameter_key].push(row)
    } else if (row.source === 'manual') {
      const key = `${row.parameter_key}|${localDayOf(row.measured_at)}`
      if (!manualByKeyDay[key]) manualByKeyDay[key] = []
      manualByKeyDay[key].push(row)
    }
  }
  const out = {}
  for (const [key, labs] of Object.entries(labByKey)) {
    const pairs = []
    for (const lab of labs.sort((a, b) => a.measured_at.localeCompare(b.measured_at))) {
      const day = localDayOf(lab.measured_at)
      const candidates = manualByKeyDay[`${key}|${day}`] || []
      if (candidates.length === 0) continue
      const labMs = new Date(lab.measured_at).getTime()
      let best = candidates[0]
      let bestDiff = Math.abs(new Date(best.measured_at).getTime() - labMs)
      for (const c of candidates.slice(1)) {
        const diff = Math.abs(new Date(c.measured_at).getTime() - labMs)
        if (diff < bestDiff || (diff === bestDiff && c.measured_at > best.measured_at)) {
          best = c
          bestDiff = diff
        }
      }
      pairs.push({
        parameterKey: key,
        day,
        manual: { id: best.id, value: best.value, measured_at: best.measured_at },
        lab: { value: lab.value, measured_at: lab.measured_at }
      })
    }
    if (pairs.length > 0) out[key] = pairs
  }
  return out
}

export function coefficientsFor(pairs) {
  const list = pairs || []
  const offset = median(list.map((p) => p.lab.value - p.manual.value))
  const factor = median(
    list.filter((p) => p.manual.value > 0 && p.lab.value > 0).map((p) => p.lab.value / p.manual.value)
  )
  return { offset, factor, pairsCount: list.length }
}

export function resolveMethod({ choice = 'auto', offset = null, factor = null, manualValues = [] } = {}) {
  if (choice === 'off') return 'off'
  if (choice === 'offset') return offset != null ? 'offset' : 'off'
  if (choice === 'factor') return factor != null ? 'factor' : offset != null ? 'offset' : 'off'
  if (offset == null) return factor != null ? 'factor' : 'off'
  const wouldClamp = manualValues.some((v) => v + offset < 0)
  if (wouldClamp && factor != null) return 'factor'
  return 'offset'
}

export function correctionFor({ method, offset = null, factor = null, value }) {
  if (method === 'offset' && offset != null) return value + offset
  if (method === 'factor' && factor != null) return value * factor
  return null
}

// Korrektur mit Klemme bei 0: negative Ergebnisse sind fachlich unmöglich,
// werden aber gemeldet, damit die Oberfläche sie zeigen kann.
export function correctedValue({ method, offset = null, factor = null, value }) {
  const raw = correctionFor({ method, offset, factor, value })
  if (raw == null) return { value: null, clamped: false }
  return raw < 0 ? { value: 0, clamped: true } : { value: raw, clamped: false }
}
