export function pushSupported(): boolean {
  // Im Electron-Fenster fehlt der Push-Dienst des Browsers; dort wäre der
  // Schalter nur kaputt. Erinnerungen laufen weiter über den Server.
  if (navigator.userAgent.includes('Electron')) return false
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && window.isSecureContext
}

export function urlBase64ToUint8Array(base64: string): Uint8Array {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4)
  const normalized = (base64 + padding).replace(/-/g, '+').replace(/_/g, '/')
  const raw = atob(normalized)
  const out = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i)
  return out
}

export const PUSH_TOPIC_LABELS: Record<string, string> = {
  measurements: 'Mess-Erinnerungen',
  todos: 'Todos',
}
