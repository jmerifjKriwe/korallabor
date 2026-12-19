// Feste Produktvorlagen für die Dosierung. Wirkungen sind als "je ml bei 100 l"
// hinterlegt und werden mit dem Beckenvolumen skaliert (wie r2rEffect in Dosing.tsx).
// Quellen: Herstellerangaben (Fauna Marin, Sangokai). Flaschen ohne veröffentlichte
// Wirkung bleiben "additional" ohne Links - die Vorlage füllt nur, was belegt ist.

export type PresetLink = { parameter_key: string; effectPerMlPer100l: number }

export type ProductPreset = {
  id: string
  brand: 'Fauna Marin' | 'Sangokai'
  name: string
  kind: 'linked' | 'additional'
  links: PresetLink[]
  /** Herstellerempfehlung in ml je 100 l und Tag, nur wo es eine klare Angabe gibt. */
  dailyMlPer100l?: number
  note?: string
}

export const PRODUCT_PRESETS: ProductPreset[] = [
  // Fauna Marin
  {
    id: 'fm-ready2reef',
    brand: 'Fauna Marin',
    name: 'Ready2Reef',
    kind: 'linked',
    links: [
      { parameter_key: 'kh', effectPerMlPer100l: 0.056 },
      { parameter_key: 'ca', effectPerMlPer100l: 0.4 }
    ],
    dailyMlPer100l: 5,
    note: 'Startmenge 5 ml/100 l; max. 25 ml/100 l und Tag'
  },
  {
    id: 'fm-elementals-ca-sr',
    brand: 'Fauna Marin',
    name: 'ELEMENTALS CA+SR',
    kind: 'linked',
    links: [
      { parameter_key: 'ca', effectPerMlPer100l: 1.9 },
      { parameter_key: 'sr', effectPerMlPer100l: 0.036 }
    ]
  },
  {
    id: 'fm-elementals-kh',
    brand: 'Fauna Marin',
    name: 'ELEMENTALS KH',
    kind: 'linked',
    links: [{ parameter_key: 'kh', effectPerMlPer100l: 0.05 }],
    note: 'max. +2 °dKH pro Tag'
  },
  {
    id: 'fm-organic',
    brand: 'Fauna Marin',
    name: 'Organic',
    kind: 'additional',
    links: [],
    dailyMlPer100l: 1,
    note: 'mit MIN-S nur 0,5 ml/100 l'
  },
  { id: 'fm-amin', brand: 'Fauna Marin', name: 'Amin', kind: 'additional', links: [], dailyMlPer100l: 0.5 },
  {
    id: 'fm-min-s',
    brand: 'Fauna Marin',
    name: 'MIN-S',
    kind: 'additional',
    links: [],
    note: 'alle 2 Tage 0,3-0,5 ml/250 l'
  },

  // Sangokai
  { id: 'sk-basis-1', brand: 'Sangokai', name: 'Basis #1', kind: 'additional', links: [] },
  {
    id: 'sk-basis-2',
    brand: 'Sangokai',
    name: 'Basis #2',
    kind: 'additional',
    links: [],
    dailyMlPer100l: 0.25,
    note: '0,25-0,5 ml/100 l je nach PO₄'
  },
  {
    id: 'sk-basis-3',
    brand: 'Sangokai',
    name: 'Basis/HED/NRG #3',
    kind: 'additional',
    links: [],
    note: '2× pro Woche 2 ml/100 l'
  },
  { id: 'sk-hed-sps-1', brand: 'Sangokai', name: 'HED SPS #1', kind: 'additional', links: [] },
  {
    id: 'sk-hed-sps-2',
    brand: 'Sangokai',
    name: 'HED SPS #2',
    kind: 'additional',
    links: [],
    dailyMlPer100l: 0.25,
    note: '0,25-0,5 ml/100 l'
  },
  {
    id: 'sk-nrg-1',
    brand: 'Sangokai',
    name: 'NRG #1',
    kind: 'additional',
    links: [],
    dailyMlPer100l: 0.25,
    note: '0,25-0,5 ml/100 l'
  },
  {
    id: 'sk-nrg-2',
    brand: 'Sangokai',
    name: 'NRG #2',
    kind: 'additional',
    links: [],
    dailyMlPer100l: 0.25,
    note: '0,25-0,5 ml/100 l'
  },
  {
    id: 'sk-balance-kh',
    brand: 'Sangokai',
    name: 'Balance KH',
    kind: 'linked',
    links: [{ parameter_key: 'kh', effectPerMlPer100l: 0.025 }],
    note: 'Gebrauchslösung (10-fach verdünnt)'
  },
  {
    id: 'sk-balance-ca-1',
    brand: 'Sangokai',
    name: 'Balance Ca-1',
    kind: 'linked',
    links: [{ parameter_key: 'ca', effectPerMlPer100l: 0.4 }],
    note: 'Gebrauchslösung'
  },
  {
    id: 'sk-balance-ca-2',
    brand: 'Sangokai',
    name: 'Balance Ca-2',
    kind: 'additional',
    links: [],
    note: 'Dosiermenge = Balance Ca-1'
  },
  {
    id: 'sk-start-np',
    brand: 'Sangokai',
    name: 'Start NP complete',
    kind: 'additional',
    links: [],
    dailyMlPer100l: 0.5,
    note: '0,5-1 ml/100 l'
  },
  {
    id: 'sk-start-p',
    brand: 'Sangokai',
    name: 'Start P complex',
    kind: 'linked',
    links: [{ parameter_key: 'po4', effectPerMlPer100l: 0.0075 }],
    dailyMlPer100l: 0.5,
    note: 'Versorgungsdosis 0,5 ml/100 l'
  }
]

const r4 = (n: number) => Math.round(n * 10000) / 10000
const r1 = (n: number) => Math.round(n * 10) / 10

export function presetLinksForVolume(
  preset: ProductPreset,
  volume: number
): { parameter_key: string; effect_per_ml: number }[] {
  if (!volume || volume <= 0) return []
  return preset.links.map((l) => ({
    parameter_key: l.parameter_key,
    effect_per_ml: r4((l.effectPerMlPer100l * 100) / volume)
  }))
}

export function presetDailyMl(preset: ProductPreset, volume: number): number | null {
  if (!preset.dailyMlPer100l || !volume || volume <= 0) return null
  return r1((preset.dailyMlPer100l * volume) / 100)
}

export type PresetFormState = {
  name: string
  kind: 'linked' | 'additional'
  links: { parameter_key: string; effect_per_ml: number }[]
  dailyTargetMl: number | null
}

/** Was das Anlegen-Formular beim Wählen einer Vorlage übernimmt (Links immer vollständig ersetzt). */
export function presetFormState(preset: ProductPreset, volume: number): PresetFormState {
  return {
    name: preset.name,
    kind: preset.kind,
    links: presetLinksForVolume(preset, volume),
    dailyTargetMl: presetDailyMl(preset, volume)
  }
}
