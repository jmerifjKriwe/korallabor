// Relationskatalog nach der Gliederung der Fauna-Marin-Wissensdatenbank.
// Die Korridor-Vorschläge stammen aus den Gauge-Zonen der öffentlichen
// Share-Seite einer ICP-Analyse (grün = Korridor, gelb = akzeptabel) und sind
// pro Becken in den Einstellungen überschreibbar. Die Eingänge sind
// Katalog-Keys aus db.js; gerechnet wird nur mit einer geschlossenen Messserie.

const FM = 'https://www.faunamarin.de/wissensdatenbank'
const fm = (slug) => `${FM}/${slug}/`

// key, short, label, inputs, Formel, Korridor (min/max = grün, acceptMin/acceptMax = gelb außen), FM-Seite
export const RELATIONS = [
  // Funktionsrelationen
  {
    key: 'rel_mg_ca',
    short: 'Mg/Ca',
    label: 'Magnesium zu Calcium',
    unit: '',
    sort: 100,
    inputs: ['mg', 'ca'],
    calc: (v) => v.mg / v.ca,
    corridor: { min: 2.7, max: 3.6, acceptMin: 2.5, acceptMax: 3.9 },
    url: fm('funktionsrelationen')
  },
  {
    key: 'rel_ca_sr',
    short: 'Ca/Sr',
    label: 'Calcium zu Strontium',
    unit: '',
    sort: 101,
    inputs: ['ca', 'sr'],
    calc: (v) => v.ca / v.sr,
    corridor: { min: 44, max: 68, acceptMin: 40, acceptMax: 74 },
    url: fm('funktionsrelationen')
  },
  {
    key: 'rel_k_ca',
    short: 'K/Ca',
    label: 'Kalium zu Calcium',
    unit: '',
    sort: 102,
    inputs: ['k', 'ca'],
    calc: (v) => v.k / v.ca,
    corridor: null,
    url: fm('funktionsrelationen')
  },
  {
    key: 'rel_cl_so4',
    short: 'Cl/SO₄',
    label: 'Chlorid zu Sulfat',
    unit: '',
    sort: 103,
    inputs: ['cl', 'so4'],
    calc: (v) => v.cl / v.so4,
    corridor: { min: 6.6, max: 8, acceptMin: 6, acceptMax: 8.8 },
    url: fm('funktionsrelationen')
  },
  {
    key: 'rel_so4_s',
    short: 'SO₄/S',
    label: 'Sulfat zu Schwefel',
    unit: '',
    sort: 104,
    inputs: ['so4', 's'],
    calc: (v) => v.so4 / v.s,
    corridor: null,
    url: fm('funktionsrelationen')
  },
  {
    key: 'rel_br_f',
    short: 'Br/F',
    label: 'Bromid zu Fluorid',
    unit: '',
    sort: 105,
    inputs: ['br', 'f'],
    calc: (v) => v.br / v.f,
    corridor: { min: 34, max: 83, acceptMin: 31, acceptMax: 90 },
    url: fm('funktionsrelationen')
  },
  {
    key: 'rel_f_i',
    short: 'F/I',
    label: 'Fluorid zu Jod',
    unit: '',
    sort: 106,
    inputs: ['f', 'i'],
    calc: (v) => v.f / v.i,
    corridor: { min: 11, max: 29, acceptMin: 9, acceptMax: 32 },
    url: fm('funktionsrelationen')
  },

  // Nährstoffrelationen (Bezeichnung und Rechnung wie im ICP-Report)
  {
    key: 'rel_no3_po4',
    short: 'NO₃/PO₄',
    label: 'Nitrat zu Phosphat',
    unit: '',
    sort: 107,
    inputs: ['no3', 'po4'],
    calc: (v) => v.no3 / v.po4,
    corridor: { min: 90, max: 110, acceptMin: 81, acceptMax: 121 },
    url: fm('gesamtphosphat-zu-nitrat')
  },
  {
    key: 'rel_po4_i',
    short: 'PO₄g/I',
    label: 'Gesamtphosphat zu Jod',
    unit: '',
    sort: 108,
    inputs: ['po4g', 'i'],
    calc: (v) => v.po4g / v.i,
    corridor: { min: 0.13, max: 1.67, acceptMin: 0.118, acceptMax: 1.837 },
    url: fm('gesamtphosphat-zu-jod')
  },
  {
    key: 'rel_po4_kh',
    short: 'PO₄g/KH',
    label: 'Gesamtphosphat zu Karbonathärte',
    unit: '',
    sort: 109,
    inputs: ['po4g', 'kh'],
    calc: (v) => v.po4g / v.kh,
    corridor: { min: 0.0031, max: 0.0118, acceptMin: 0.0028, acceptMax: 0.01298 },
    url: fm('karbonat-p-relation')
  },

  // Salinitätslinie (Wert je psu, vergleichbar über verschiedene Salzgehalte)
  {
    key: 'rel_ca_psu',
    short: 'Ca/psu',
    label: 'Calcium je psu',
    unit: '',
    sort: 110,
    inputs: ['ca', 'sal'],
    calc: (v) => v.ca / v.sal,
    corridor: { min: 11.1, max: 12.9, acceptMin: 10, acceptMax: 14.1 },
    url: fm('salinitaetslinie')
  },
  {
    key: 'rel_mg_psu',
    short: 'Mg/psu',
    label: 'Magnesium je psu',
    unit: '',
    sort: 111,
    inputs: ['mg', 'sal'],
    calc: (v) => v.mg / v.sal,
    corridor: { min: 33.3, max: 42.6, acceptMin: 30, acceptMax: 46.8 },
    url: fm('salinitaetslinie')
  },
  {
    key: 'rel_sr_psu',
    short: 'Sr/psu',
    label: 'Strontium je psu',
    unit: '',
    sort: 112,
    inputs: ['sr', 'sal'],
    calc: (v) => v.sr / v.sal,
    corridor: { min: 0.18, max: 0.26, acceptMin: 0.16, acceptMax: 0.29 },
    url: fm('salinitaetslinie')
  },
  {
    key: 'rel_k_psu',
    short: 'K/psu',
    label: 'Kalium je psu',
    unit: '',
    sort: 113,
    inputs: ['k', 'sal'],
    calc: (v) => v.k / v.sal,
    corridor: { min: 10.6, max: 12.4, acceptMin: 9.63, acceptMax: 13.64 },
    url: fm('salinitaetslinie')
  },
  {
    key: 'rel_b_psu',
    short: 'B/psu',
    label: 'Bor je psu',
    unit: '',
    sort: 114,
    inputs: ['b', 'sal'],
    calc: (v) => v.b / v.sal,
    corridor: { min: 0.11, max: 0.16, acceptMin: 0.1, acceptMax: 0.176 },
    url: fm('salinitaetslinie')
  },
  {
    key: 'rel_cl_psu',
    short: 'Cl/psu',
    label: 'Chlorid je psu',
    unit: '',
    sort: 115,
    inputs: ['cl', 'sal'],
    calc: (v) => v.cl / v.sal,
    corridor: { min: 519, max: 597, acceptMin: 470, acceptMax: 657 },
    url: fm('salinitaetslinie')
  },
  {
    key: 'rel_so4_psu',
    short: 'SO₄/psu',
    label: 'Sulfat je psu',
    unit: '',
    sort: 116,
    inputs: ['so4', 'sal'],
    calc: (v) => v.so4 / v.sal,
    corridor: { min: 71, max: 84, acceptMin: 64, acceptMax: 92 },
    url: fm('salinitaetslinie')
  },

  // Nur Import: Werte, die nur das Labor liefert (kein eigener Rechenweg)
  {
    key: 'fss',
    short: 'FSS',
    label: 'FSS-Wert',
    unit: '',
    sort: 117,
    inputs: [],
    importOnly: true,
    corridor: { min: 80, max: 120, acceptMin: 70, acceptMax: 130 },
    url: fm('fss-wert')
  },
  {
    key: 'ionbalance',
    short: 'Ionenbilanz',
    label: 'Ionenbilanz',
    unit: '%',
    sort: 118,
    inputs: [],
    importOnly: true,
    // Aus dem FM-Text abgeleitet (±10 % Abweichung ist auffällig), nicht aus dem Gauge.
    corridor: { min: -5, max: 5, acceptMin: -10, acceptMax: 10 },
    url: fm('ionenbilanz')
  }
]

export const RELATION_PARAMETERS = RELATIONS.map((r) => ({
  key: r.key,
  short: r.short,
  label: r.label,
  unit: r.unit,
  sort: r.sort,
  group: 'rel',
  url: r.url,
  min: r.corridor?.min ?? null,
  max: r.corridor?.max ?? null,
  acceptMin: r.corridor?.acceptMin ?? null,
  acceptMax: r.corridor?.acceptMax ?? null
}))

// Rechnet alle Relationen, deren Eingänge in values vorliegen. Relationen ohne
// jeden Eingang fehlen ganz; fehlt ein Teil, steht das in missing.
export function computeRelations(values, relations = RELATIONS) {
  const out = {}
  for (const rel of relations) {
    if (rel.importOnly) continue
    const present = rel.inputs.filter((k) => values[k] != null)
    if (present.length === 0) continue
    const missing = rel.inputs.filter((k) => values[k] == null)
    if (missing.length > 0) {
      out[rel.key] = { missing }
      continue
    }
    const value = rel.calc(values)
    if (!Number.isFinite(value)) {
      out[rel.key] = { missing: rel.inputs.filter((k) => !values[k]) }
      continue
    }
    out[rel.key] = { value }
  }
  return out
}

// Verlauf einer Relation: nur Messzeitpunkte, an denen alle Eingänge vorliegen.
export function relationSeries(relation, rows) {
  if (!relation.calc) return []
  const byTime = {}
  for (const row of rows) {
    if (!relation.inputs.includes(row.parameter_key)) continue
    if (!byTime[row.measured_at]) byTime[row.measured_at] = {}
    byTime[row.measured_at][row.parameter_key] = row.value
  }
  const out = []
  for (const [measured_at, values] of Object.entries(byTime)) {
    if (relation.inputs.some((k) => values[k] == null)) continue
    const value = relation.calc(values)
    if (!Number.isFinite(value)) continue
    out.push({ measured_at, value })
  }
  return out.sort((a, b) => a.measured_at.localeCompare(b.measured_at))
}

// Ergänzt berechnete Relationswerte für die Übersicht. Gespeicherte Werte
// derselben (oder einer neueren) Messserie bleiben unangetastet.
export function mergeComputedRelations(params, { values = {}, measuredAt = null, catalog = {} } = {}) {
  const computed = computeRelations(values)
  const byKey = Object.fromEntries(RELATIONS.map((r) => [r.key, r]))
  return params.map((p) => {
    if (!byKey[p.key]) return p
    if (p.last && measuredAt && p.last.measured_at >= measuredAt) return p
    const c = computed[p.key]
    if (c?.value != null) {
      return {
        ...p,
        computed: true,
        last: {
          parameter_key: p.key,
          value: c.value,
          measured_at: measuredAt,
          source: 'computed',
          medium: 'tank',
          note: null,
          reference: null
        }
      }
    }
    if (c?.missing?.length) return { ...p, computed: true, missing: c.missing.map((k) => catalog[k]?.short ?? k) }
    return p
  })
}
