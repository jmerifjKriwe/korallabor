import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App'
import './index.css'
import { applyTheme, loadTheme } from './lib/theme'

// Vor dem ersten Render anwenden, damit kein Theme-Wechsel aufblitzt.
applyTheme(loadTheme())

// Service Worker nur im Produktions-Build: in der Entwicklung würde sein Cache HMR stören.
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  navigator.serviceWorker.register('/sw.js').catch((err) => console.error('Service Worker:', err))
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </React.StrictMode>
)
