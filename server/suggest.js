const r1 = (n) => Math.round(n * 10) / 10
const r2 = (n) => Math.round(n * 100) / 100
const DAY = 864e5
const normalizePause = (s) => (s && s.length === 10 ? s + 'T23:59:59' : s)

export function fmtNum(n, digits = 2) {
  if (n == null || Number.isNaN(n)) return '–'
  return n.toLocaleString('de-DE', { maximumFractionDigits: digits })
}

// Verbrauch schätzen: in einem Fenster mit mehreren Messungen gilt
//   Verbrauch/Tag ≈ dosierte Wirkung/Tag − Steigung der Messwerte
// (Ist der Wert trotz Dosierung gestiegen, war die Dosierung zu hoch.)
function estimateConsumption({ measurements, entries, effect, dailyTarget, windowDays = 30 }) {
  if (!Array.isArray(measurements) || measurements.length < 2) return null
  const endMs = new Date(measurements[measurements.length - 1].measured_at).getTime()
  const startMs = Math.max(new Date(measurements[0].measured_at).getTime(), endMs - windowDays * DAY)
  const inWindow = measurements.filter((m) => new Date(m.measured_at).getTime() >= startMs)
  if (inWindow.length < 2) return null
  const first = inWindow[0]
  const last = inWindow[inWindow.length - 1]
  const days = (new Date(last.measured_at).getTime() - new Date(first.measured_at).getTime()) / DAY
  if (days < 0.5) return null
  const slopePerDay = (last.value - first.value) / days
  let dosedMl = null
  if (Array.isArray(entries)) {
    dosedMl = entries
      .filter((e) => {
        const t = new Date(e.dosed_at).getTime()
        return t >= startMs && t <= endMs
      })
      .reduce((n, e) => n + e.amount_ml, 0)
  }
  const dosedEffectPerDay = dosedMl != null && dosedMl > 0 ? (dosedMl * effect) / days : dailyTarget * effect
  const consumedPerDay = dosedEffectPerDay - slopePerDay
  return { consumedPerDay, slopePerDay, days: Math.round(days), dosedEffectPerDay }
}

export function buildSuggestions({
  products,
  linksByProduct,
  lastByParam,
  corridorByParam,
  catalogByKey,
  today,
  historyByParam = {},
  entriesByProduct = {}
}) {
  const suggestions = []
  for (const p of products) {
    const links = linksByProduct[p.id] || []
    if (p.kind !== 'linked' || links.length === 0) continue
    const isPaused = !!p.paused_until && normalizePause(p.paused_until) >= today
    for (const l of links) {
      const last = lastByParam[l.parameter_key]
      const c = corridorByParam[l.parameter_key]
      if (!last || !c || c.corridor_min == null || c.corridor_max == null) continue
      const meta = catalogByKey[l.parameter_key] || { short: l.parameter_key, label: l.parameter_key, unit: '' }
      const value = last.value
      const min = c.corridor_min
      const max = c.corridor_max
      const unit = meta.unit ? ' ' + meta.unit : ''
      const effect = l.effect_per_ml
      const est = estimateConsumption({
        measurements: historyByParam[l.parameter_key],
        entries: entriesByProduct[p.id],
        effect,
        dailyTarget: p.daily_target_ml
      })

      // Anpassungen zielen aufs Optimum, nicht nur auf den Korridorrand.
      const goal = meta.optimal ?? (min + max) / 2

      if (value > max) {
        const overshoot = value - goal
        const dailyEffect = p.daily_target_ml * effect
        let maintenance
        let pauseDays
        let basis
        if (est && est.consumedPerDay > 0) {
          maintenance = r1(est.consumedPerDay / effect)
          pauseDays = Math.min(14, Math.max(0, r2(overshoot / est.consumedPerDay)))
          basis = `Schätzung aus Verbrauch der letzten ${est.days} Tage`
        } else {
          const reduction = effect > 0 ? Math.min(p.daily_target_ml, overshoot / effect) : 0
          maintenance = Math.max(0, r1(p.daily_target_ml - reduction))
          pauseDays = dailyEffect > 0 ? Math.min(14, Math.max(0, r2(overshoot / dailyEffect))) : 1
          basis = 'Faustregel, zu wenig Messhistorie'
        }
        const dosesSkipped = Math.ceil(pauseDays * (p.doses_per_day || 1))
        const parts = [`${meta.short} ist zu hoch: ${fmtNum(value)}${unit}, Optimum ${fmtNum(goal)}${unit}.`]
        const pauseText =
          pauseDays >= 1
            ? `${pauseDays === 1 ? '1 Tag' : fmtNum(pauseDays, 1) + ' Tage'} pausieren`
            : `${Math.round(pauseDays * 24)} Stunden pausieren`
        parts.push(
          `${pauseText}${dosesSkipped > 0 ? ` (≈ ${dosesSkipped} ${dosesSkipped === 1 ? 'Dosis' : 'Dosen'})` : ''}.`
        )
        if (maintenance > 0) parts.push(`Danach mit ${fmtNum(maintenance, 1)} ml/Tag weiterdosieren (${basis}).`)
        else parts.push(`Danach nicht weiterdosieren (${basis}).`)
        suggestions.push({
          productId: p.id,
          productName: p.name,
          parameterKey: l.parameter_key,
          parameterLabel: meta.label,
          severity: 'high',
          value,
          corridorMin: min,
          corridorMax: max,
          measuredAt: last.measured_at,
          currentTarget: p.daily_target_ml,
          suggestedTarget: maintenance,
          pauseDays,
          dosesSkipped,
          pausedUntil: p.paused_until,
          alreadyPaused: isPaused,
          basis,
          applied: p.daily_target_ml === maintenance && isPaused,
          message: parts.join(' ')
        })
      } else if (value < min) {
        const deficit = goal - value
        const increase = effect > 0 ? deficit / effect : 0
        let target = r1(p.daily_target_ml + increase)
        let basis = 'Faustregel'
        if (est && est.consumedPerDay > 0) {
          const fromEstimate = r1(est.consumedPerDay / effect)
          if (fromEstimate > target) {
            target = fromEstimate
            basis = `Schätzung aus Verbrauch der letzten ${est.days} Tage`
          }
        }
        const parts = [`${meta.short} ist zu niedrig: ${fmtNum(value)}${unit}, Optimum ${fmtNum(goal)}${unit}.`]
        if (increase > 0)
          parts.push(
            `Dosierung um ${fmtNum(r1(increase), 1)} ml/Tag erhöhen (auf ${fmtNum(target, 1)} ml/Tag, ${basis}).`
          )
        suggestions.push({
          productId: p.id,
          productName: p.name,
          parameterKey: l.parameter_key,
          parameterLabel: meta.label,
          severity: 'low',
          value,
          corridorMin: min,
          corridorMax: max,
          measuredAt: last.measured_at,
          currentTarget: p.daily_target_ml,
          suggestedTarget: target,
          pauseDays: 0,
          pausedUntil: p.paused_until,
          alreadyPaused: isPaused,
          basis,
          applied: p.daily_target_ml === target,
          message: parts.join(' ')
        })
      }
    }
  }
  return suggestions
}
