import type { Measurement } from '../types'

// Anzeigewert: im kalibrierten Modus die gespeicherte Korrektur, sonst der Originalwert.
export function shownValue(m: Pick<Measurement, 'value' | 'calibrated_value'>, calibrated: boolean): number {
  return calibrated && m.calibrated_value != null ? m.calibrated_value : m.value
}

export function isCorrected(m: Pick<Measurement, 'calibrated_value'>): boolean {
  return m.calibrated_value != null
}
