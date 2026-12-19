const r1 = (n) => Math.round(n * 10) / 10

export function fmtNum(n, digits = 2) {
  if (n == null || Number.isNaN(n)) return '–'
  return n.toLocaleString('de-DE', { maximumFractionDigits: digits })
}

export function buildSuggestions({ products, linksByProduct, lastByParam, corridorByParam, catalogByKey, today }) {
  const suggestions = []
  for (const p of products) {
    const links = linksByProduct[p.id] || []
    if (p.kind !== 'linked' || links.length === 0) continue
    const isPaused = !!p.paused_until && p.paused_until >= today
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

      if (value > max) {
        const overshoot = value - max
        const dailyEffect = p.daily_target_ml * effect
        const reduction = effect > 0 ? Math.min(p.daily_target_ml, overshoot / effect) : 0
        const pauseDays = dailyEffect > 0 ? Math.min(14, Math.max(1, Math.ceil(overshoot / dailyEffect))) : 0
        const target = Math.max(0, r1(p.daily_target_ml - reduction))
        const parts = [`${meta.short} ist zu hoch: ${fmtNum(value)}${unit} statt maximal ${fmtNum(max)}${unit}.`]
        if (reduction > 0) parts.push(`Dosierung von ${p.name} um ${fmtNum(r1(reduction), 1)} ml/Tag reduzieren.`)
        if (pauseDays > 0) parts.push(`${pauseDays} ${pauseDays === 1 ? 'Tag' : 'Tage'} aussetzen.`)
        suggestions.push({
          productId: p.id, productName: p.name, parameterKey: l.parameter_key, parameterLabel: meta.label,
          severity: 'high', value, corridorMin: min, corridorMax: max, measuredAt: last.measured_at,
          currentTarget: p.daily_target_ml, suggestedTarget: target, pauseDays, pausedUntil: p.paused_until,
          alreadyPaused: isPaused, message: parts.join(' '),
        })
      } else if (value < min) {
        const deficit = min - value
        const increase = effect > 0 ? deficit / effect : 0
        const target = r1(p.daily_target_ml + increase)
        const parts = [`${meta.short} ist zu niedrig: ${fmtNum(value)}${unit} statt mindestens ${fmtNum(min)}${unit}.`]
        if (increase > 0) parts.push(`Dosierung von ${p.name} um ${fmtNum(r1(increase), 1)} ml/Tag erhöhen.`)
        suggestions.push({
          productId: p.id, productName: p.name, parameterKey: l.parameter_key, parameterLabel: meta.label,
          severity: 'low', value, corridorMin: min, corridorMax: max, measuredAt: last.measured_at,
          currentTarget: p.daily_target_ml, suggestedTarget: target, pauseDays: 0, pausedUntil: p.paused_until,
          alreadyPaused: isPaused, message: parts.join(' '),
        })
      }
    }
  }
  return suggestions
}