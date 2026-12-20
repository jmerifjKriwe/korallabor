export type Aquarium = {
  id: number
  name: string
  volume_liters: number
  created_at: string
  salt_id: number | null
  salt_brand?: string | null
  salt_name?: string | null
  reminder_days: number
}

export type Measurement = {
  id: number
  parameter_key: string
  value: number
  measured_at: string
  note?: string | null
  source?: 'manual' | 'lab' | 'computed'
  reference?: string | null
  medium?: 'tank' | 'osmosis'
  calibrated_value?: number | null
  calibration_id?: number | null
}

export type Parameter = {
  key: string
  short: string
  label: string
  unit: string
  sort: number
  group_name?: string
  corridor_min: number | null
  corridor_max: number | null
  acceptable_min: number | null
  acceptable_max: number | null
  optimal: number | null
  computed?: boolean
  missing?: string[]
  source_url?: string | null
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
  recentEntries?: { id: number; amount_ml: number; dosed_at: string; note?: string | null }[]
  perDose?: number
  pausedActive?: boolean
  doses_per_day?: number
  auto_plan?: number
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
  dosesSkipped?: number
  pausedUntil: string | null
  alreadyPaused: boolean
  basis?: string
  applied?: boolean
  message: string
}

export type Reminder = {
  days: number
  lastMeasurementAt: string | null
  nextDueAt: string | null
  due: boolean
}

export type Overview = {
  aquarium: Aquarium
  parameters: Parameter[]
  dosing: DosingProduct[]
  suggestions: Suggestion[]
  recent: Measurement[]
  today: string
  consumption: {
    parameter_key: string
    perDay: number
    products: string[]
    short: string
    label: string
    unit: string
  }[]
  reminder: Reminder
}

export type Salt = {
  id: number
  brand: string
  name: string
  factor: number
  note: string | null
}

export type WaterChange = {
  id: number
  aquarium_id: number
  liters: number
  salt_id: number | null
  salinity_before: number | null
  salinity_after: number | null
  note: string | null
  changed_at: string
  salt_brand?: string | null
  salt_name?: string | null
}

export type TodoRhythm = 'daily' | 'weekly' | 'biweekly' | 'monthly'
export type TodoMode = 'interval' | 'fixed'
export type TodoStatus = 'pending' | 'due' | 'overdue'

export type Todo = {
  id: number
  aquarium_id: number
  title: string
  note: string | null
  rhythm: TodoRhythm
  mode: TodoMode
  anchor_at: string | null
  next_due_at: string
  due_time: string | null
  due_time_effective: string
  last_done_at: string | null
  done_count: number
  created_at: string
  status: TodoStatus
  days_until: number
}

export type LabParse = {
  entries: { parameter_key: string; value: number; belowLimit: boolean }[]
  unknown: string[]
}

export type AppSettings = {
  todo_due_time: string
  calibration_default: 'original' | 'calibrated'
}

export type CalibrationMethod = 'offset' | 'factor'
export type CalibrationMethodChoice = 'auto' | 'offset' | 'factor' | 'off'

export type CalibrationPair = {
  day: string
  manualId: number
  manualValue: number
  manualAt: string
  labValue: number
  labAt: string
}

export type CalibrationPreviewRow = {
  parameter_key: string
  short: string
  label: string
  unit: string
  pairs: CalibrationPair[]
  offset: number | null
  factor: number | null
  pairsCount: number
  targets_count: number
  auto_method: CalibrationMethod
  resolved_method: CalibrationMethod | 'off'
}

export type CalibrationPreview = {
  period_from: string
  period_to: string
  overlaps: number
  parameters: CalibrationPreviewRow[]
}

export type Calibration = {
  id: number
  aquarium_id: number
  period_from: string
  period_to: string
  applied_at: string | null
  created_at: string
}

export type CalibrationValue = {
  calibration_id: number
  parameter_key: string
  method: CalibrationMethod
  offset_value: number | null
  factor_value: number | null
  pairs_count: number
  short: string
  label: string
  unit: string
}

export type CalibrationWindow = Calibration & {
  parameters: CalibrationValue[]
  corrected: number
  missing: number
}

export type CalibrationApplyResult = {
  calibration: Calibration
  corrected: number
  overwritten: number
  clamped: number
  parameters: {
    parameter_key: string
    method: CalibrationMethod
    offset: number | null
    factor: number | null
    pairs_count: number
  }[]
}
