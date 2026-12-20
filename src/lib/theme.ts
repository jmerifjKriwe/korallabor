export type ThemeId = 'ozean' | 'sonar' | 'riff'

export const THEMES: { id: ThemeId; label: string }[] = [
  { id: 'ozean', label: 'Ozean' },
  { id: 'sonar', label: 'Sonar' },
  { id: 'riff', label: 'Riff bei Tag' }
]

const STORAGE_KEY = 'korallabor.theme'

const THEME_COLORS: Record<ThemeId, string> = {
  ozean: '#09151c',
  sonar: '#05080a',
  riff: '#f5f0e4'
}

/** Liest den aktuellen Token-Wert – für Bibliotheken, die echte Farbwerte brauchen (z. B. Recharts). */
export function cssVar(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim()
}

export function loadTheme(): ThemeId {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    if (THEMES.some((t) => t.id === saved)) return saved as ThemeId
  } catch {
    // Ohne localStorage gilt das Standard-Theme.
  }
  return 'ozean'
}

export function applyTheme(id: ThemeId): void {
  document.documentElement.dataset.theme = id
  try {
    localStorage.setItem(STORAGE_KEY, id)
  } catch {
    // Speichern ist optional - das Theme gilt trotzdem für diese Sitzung.
  }
  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta) meta.setAttribute('content', THEME_COLORS[id])
}
