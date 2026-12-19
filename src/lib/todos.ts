import type { Todo, TodoRhythm, TodoStatus } from '../types'
import { dayStr } from './format'

export const rhythmLabel: Record<TodoRhythm, string> = {
  daily: 'täglich',
  weekly: 'wöchentlich',
  biweekly: '2-wöchentlich',
  monthly: 'monatlich',
}

// z. B. "ab Erledigung", "fester Termin · sonntags", "fester Termin · 1. des Monats"
export function modeHint(todo: Pick<Todo, 'mode' | 'rhythm' | 'anchor_at'>): string {
  if (todo.mode !== 'fixed' || !todo.anchor_at) return 'ab Erledigung'
  const d = new Date(todo.anchor_at + 'T00:00:00Z')
  if (todo.rhythm === 'daily') return 'fester Termin · täglich'
  if (todo.rhythm === 'monthly') return `fester Termin · ${d.getUTCDate()}. des Monats`
  const weekday = d.toLocaleDateString('de-DE', { weekday: 'long', timeZone: 'UTC' })
  return `fester Termin · ${weekday.toLowerCase()}s`
}

export type TodoTone = 'low' | 'high' | ''

export const todoTone = (status: TodoStatus): TodoTone =>
  status === 'due' ? 'low' : status === 'overdue' ? 'high' : ''

export const todoColor = (status: TodoStatus) =>
  status === 'due' ? 'var(--warn)' : status === 'overdue' ? 'var(--danger)' : 'var(--border)'

export function lastDoneText(last: string | null, today = dayStr()): string {
  if (!last) return 'noch nie erledigt'
  const days = Math.round((Date.parse(today + 'T00:00:00Z') - Date.parse(last + 'T00:00:00Z')) / 864e5)
  if (days <= 0) return 'zuletzt erledigt heute'
  return `zuletzt erledigt vor ${days} ${days === 1 ? 'Tag' : 'Tagen'}`
}
