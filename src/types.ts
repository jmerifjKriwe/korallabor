export type Aquarium = {
  id: number
  name: string
  volume_liters: number
  created_at: string
}

export type Measurement = {
  id: number
  parameter_key: string
  value: number
  measured_at: string
  note?: string | null
}

export type Parameter = {
  key: string
  short: string
  label: string
  unit: string
  sort: number
  corridor_min: number | null
  corridor_max: number | null
  last: Measurement | null
  spark: { value: number; measured_at: string }[]
}

export type DosingLink = {
  product_id: number
  parameter_key: string
  effect_per_ml: number
}

export type DosingProduct = {
  id: number
  aquarium_id: number
  name: string
  kind: 'linked' | 'additional'
  daily_target_ml: number
  paused_until: string | null
  note: string | null
  links: DosingLink[]
  todayMl: number
  history: { day: string; ml: number }[]
  last: { amount_ml: number; dosed_at: string } | null
}

export type Suggestion = {
  productId: number
  productName: string
  parameterKey: string
  parameterLabel: string
  severity: 'high' | 'low'
  value: number
  corridorMin: number
  corridorMax: number
  measuredAt: string
  currentTarget: number
  suggestedTarget: number
  pauseDays: number
  pausedUntil: string | null
  alreadyPaused: boolean
  message: string
}

export type Overview = {
  aquarium: Aquarium
  parameters: Parameter[]
  dosing: DosingProduct[]
  suggestions: Suggestion[]
  recent: Measurement[]
  today: string
}