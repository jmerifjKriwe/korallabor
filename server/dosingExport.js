const r2 = (n) => Math.round(n * 100) / 100

// Baut die JSON-Antwort des Read-only-Exports. products kommt aus dosingFor(),
// suggestions aus buildSuggestions() – hier wird nur die Form festgelegt.
export function buildDosingExport({ aquarium, products, suggestions, generatedAt }) {
  const byProduct = {}
  for (const s of suggestions) {
    if (!byProduct[s.productId]) byProduct[s.productId] = []
    byProduct[s.productId].push({
      parameter_key: s.parameterKey,
      severity: s.severity,
      suggested_target_ml: s.suggestedTarget,
      pause_days: s.pauseDays ?? 0,
      doses_to_skip: s.dosesSkipped ?? 0,
      message: s.message
    })
  }
  return {
    schema_version: 1,
    generated_at: generatedAt,
    aquarium: {
      id: aquarium.id,
      name: aquarium.name,
      volume_liters: aquarium.volume_liters
    },
    products: products.map((p) => ({
      id: p.id,
      name: p.name,
      kind: p.kind,
      daily_target_ml: r2(p.daily_target_ml),
      doses_per_day: Math.max(1, Number(p.doses_per_day) || 1),
      per_dose_ml: r2(p.perDose ?? p.daily_target_ml / Math.max(1, Number(p.doses_per_day) || 1)),
      paused_until: p.paused_until ?? null,
      auto_plan: !!p.auto_plan,
      links: (p.links || []).map((l) => ({
        parameter_key: l.parameter_key,
        effect_per_ml: l.effect_per_ml
      })),
      recommendations: byProduct[p.id] || []
    }))
  }
}
