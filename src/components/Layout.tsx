import { useState } from 'react'
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom'
import { useAquarium } from '../App'
import { applyTheme, loadTheme, THEMES, type ThemeId } from '../lib/theme'

function CoralLogo() {
  return (
    <svg width="26" height="26" viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <path className="logo-blue" d="M16 29V16" strokeWidth="2.4" strokeLinecap="round" />
      <path
        d="M16 18c-2-4-7-4-7-9 0-2 1-3.5 2.5-3.5S14 7 14 9c0 2 1 3 2 4"
        className="logo-green"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <path
        d="M16 20c2-4 7-4 7-9 0-2-1-3.5-2.5-3.5S18 9 18 11c0 2-1 3-2 4"
        className="logo-blue"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <path className="logo-red" d="M16 24c-1.5-2.5-5-2.8-5-6" strokeWidth="2" strokeLinecap="round" />
    </svg>
  )
}

export default function Layout() {
  const { aquariums, selectedId, select, todoSummary, calibrated, setCalibrated } = useAquarium()
  const navigate = useNavigate()
  const [theme, setTheme] = useState<ThemeId>(loadTheme)
  const current = aquariums.find((a) => a.id === selectedId)

  function changeTheme(id: ThemeId) {
    // Erst anwenden, dann rendern: Komponenten lesen Tokens direkt beim Render.
    applyTheme(id)
    setTheme(id)
  }

  return (
    <>
      <header className="app-header">
        <Link to="/" className="brand" style={{ color: 'inherit' }}>
          <CoralLogo />
          Korallabor
        </Link>
        {aquariums.length > 0 && (
          <div className="aqua-switch">
            <select value={selectedId ?? ''} onChange={(e) => select(Number(e.target.value))}>
              {aquariums.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} · {a.volume_liters} l
                </option>
              ))}
            </select>
          </div>
        )}
        <div className="theme-switch">
          <select aria-label="Theme" value={theme} onChange={(e) => changeTheme(e.target.value as ThemeId)}>
            {THEMES.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
              </option>
            ))}
          </select>
        </div>
        <label
          className="row"
          style={{ gap: 6, fontSize: 13, cursor: 'pointer' }}
          title="Kalibrierte statt Original-Messwerte anzeigen"
        >
          <input type="checkbox" checked={calibrated} onChange={(e) => setCalibrated(e.target.checked)} />
          Kalibriert
        </label>
        <nav className="nav">
          <NavLink to="/" end>
            Übersicht
          </NavLink>
          <NavLink to="/messungen">Messungen</NavLink>
          <NavLink to="/dosierung">Dosierung</NavLink>
          <NavLink to="/kalibrierung">Kalibrierung</NavLink>
          <NavLink to="/salz">Salz</NavLink>
          <NavLink to="/aufgaben">
            Aufgaben
            {todoSummary.due + todoSummary.overdue > 0 && (
              <span className={'nav-count ' + (todoSummary.overdue > 0 ? 'high' : 'low')}>
                {todoSummary.due + todoSummary.overdue}
              </span>
            )}
          </NavLink>
          <NavLink to="/einstellungen">Einstellungen</NavLink>
          <button
            type="button"
            className="btn primary"
            style={{ marginLeft: 8 }}
            onClick={() => navigate('/messung/neu')}
          >
            + Messung
          </button>
        </nav>
      </header>
      <main className="page">
        {current && <Outlet />}
        {!current && <p className="muted">Kein Aquarium vorhanden – lege eins in den Einstellungen an.</p>}
      </main>
    </>
  )
}
