import type { Parameter } from '../types'
import { fmtNum } from './format'

export const GROUP_ORDER: { id: string; label: string }[] = [
  { id: 'basis', label: 'Basiswerte' },
  { id: 'physik', label: 'Physikalische Werte' },
  { id: 'makro', label: 'Makroelemente & Halogene' },
  { id: 'naehr', label: 'Nährstoffe' },
  { id: 'spuren', label: 'Spurenelemente' },
  { id: 'sonstige', label: 'Sonstige & Schadstoffe' },
  { id: 'rel', label: 'Relationswerte' },
  { id: 'upgrade', label: 'Upgrades' }
]

export function groupParams<T extends { group_name?: string }>(list: T[]): Record<string, T[]> {
  const map: Record<string, T[]> = {}
  for (const p of list) {
    const key = p.group_name || 'basis'
    if (!map[key]) map[key] = []
    map[key].push(p)
  }
  return map
}

// Dichte/Leitfähigkeit sind alternative Messwege zur Salinität – grobe Umrechnung als Hinweis.
export function psuHint(key: string, raw: string): string | null {
  const v = Number(String(raw).replace(',', '.'))
  if (!raw || Number.isNaN(v) || v <= 0) return null
  if (key === 'cond') return `≈ ${fmtNum((v * 35) / 53, 1)} psu Salinität (Faustformel)`
  if (key === 'density' || key === 'rel_density') return `≈ ${fmtNum((v - 1) * 1500, 1)} psu Salinität (Faustformel)`
  return null
}

export function corridorText(p: Pick<Parameter, 'corridor_min' | 'corridor_max' | 'unit'>): string {
  if (p.corridor_min == null && p.corridor_max == null) return ''
  return `Korridor ${fmtNum(p.corridor_min)}–${fmtNum(p.corridor_max)}${p.unit ? ' ' + p.unit : ''}`
}
