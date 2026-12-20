import net from 'node:net'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { app, BrowserWindow, dialog, Menu, shell } from 'electron'
import electronUpdater from 'electron-updater'

// Electron-Hülle: startet den bestehenden Korallabor-Server im Main-Prozess und
// zeigt ihn in einem Fenster. Der Server bleibt die einzige Quelle der App.

// electron-updater ist CommonJS; der benannte Export wird von Node-ESM nicht
// erkannt, deshalb über das Default-Objekt.
const { autoUpdater } = electronUpdater

const root = app.getAppPath()
let mainWindow = null

if (!app.requestSingleInstanceLock()) {
  // Zweiter Start: kein zweiter Server, nur das bestehende Fenster nach vorn holen.
  app.quit()
} else {
  app.on('second-instance', () => {
    if (!mainWindow) return
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.show()
    mainWindow.focus()
  })
  app.whenReady().then(bootstrap).catch(fatal)
}

function freePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer()
    probe.unref()
    probe.once('error', reject)
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address()
      probe.close(() => resolve(port))
    })
  })
}

async function waitForServer(url, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs
  for (;;) {
    try {
      const res = await fetch(url)
      if (res.ok) return
    } catch {
      // Server noch nicht erreichbar: weiter warten.
    }
    if (Date.now() >= deadline) throw new Error(`Server nicht erreichbar: ${url}`)
    await new Promise((resolve) => setTimeout(resolve, 200))
  }
}

async function startServer() {
  const port = await freePort()
  Object.assign(process.env, {
    PORT: String(port),
    KORALLABOR_HOST: '127.0.0.1',
    NODE_ENV: 'production',
    // In der Entwicklung das vorhandene data/ nutzen, installiert das userData-Verzeichnis.
    KORALLABOR_DATA_DIR: app.isPackaged ? app.getPath('userData') : path.join(root, 'data'),
    KORALLABOR_DIST: path.join(root, 'dist')
  })
  await import(pathToFileURL(path.join(root, 'server/index.js')).href)
  const url = `http://127.0.0.1:${port}`
  await waitForServer(url + '/')
  return url
}

async function bootstrap() {
  const url = await startServer()
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    show: false,
    webPreferences: { contextIsolation: true, nodeIntegration: false }
  })
  Menu.setApplicationMenu(buildMenu())
  mainWindow.loadURL(url).catch(fatal)
  mainWindow.once('ready-to-show', () => mainWindow.show())
  mainWindow.webContents.on('will-navigate', (event, targetUrl) => {
    try {
      if (new URL(targetUrl).origin === new URL(url).origin) return
    } catch {
      // Unparsebare Ziele wie externe Links behandeln.
    }
    event.preventDefault()
    shell.openExternal(targetUrl).catch((err) => console.error('Externer Link fehlgeschlagen:', err))
  })
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url).catch((err) => console.error('Externer Link fehlgeschlagen:', err))
    return { action: 'deny' }
  })
  // Update-Prüfung nur im Paket: in der Entwicklung gibt es keine app-update.yml,
  // und Fehler (z. B. offline) dürfen den Start nie blockieren.
  if (app.isPackaged) {
    autoUpdater.on('error', (err) => console.error('Update-Fehler:', err))
    autoUpdater.checkForUpdatesAndNotify().catch((err) => console.error('Update-Prüfung fehlgeschlagen:', err))
  }
  if (process.env.KORALLABOR_SMOKE === '1') {
    // Exit 0 nur, wenn die React-App wirklich gerendert hat – nicht schon, wenn
    // die Seite (z. B. eine Fehlerseite) fertig geladen ist.
    mainWindow.webContents.once('did-finish-load', async () => {
      try {
        const mounted = await mainWindow.webContents.executeJavaScript(
          "document.querySelector('#root')?.childElementCount > 0"
        )
        if (mounted) {
          console.log('SMOKE OK')
          app.exit(0)
        } else {
          console.error('SMOKE FAILED: App nicht gerendert')
          app.exit(1)
        }
      } catch (err) {
        console.error('SMOKE FAILED:', err)
        app.exit(1)
      }
    })
    setTimeout(() => {
      console.error('SMOKE TIMEOUT')
      app.exit(1)
    }, 30000)
  }
}

function buildMenu() {
  const isMac = process.platform === 'darwin'
  const template = [
    ...(isMac ? [{ role: 'appMenu' }] : []),
    {
      label: 'Datei',
      submenu: [{ label: 'Beenden', role: 'quit' }]
    },
    {
      label: 'Bearbeiten',
      submenu: [
        { label: 'Rückgängig', role: 'undo' },
        { label: 'Wiederholen', role: 'redo' },
        { type: 'separator' },
        { label: 'Ausschneiden', role: 'cut' },
        { label: 'Kopieren', role: 'copy' },
        { label: 'Einfügen', role: 'paste' },
        { label: 'Alles auswählen', role: 'selectAll' }
      ]
    },
    {
      label: 'Ansicht',
      submenu: [
        { label: 'Neu laden', role: 'reload' },
        { label: 'Entwicklerwerkzeuge', role: 'toggleDevTools' },
        { type: 'separator' },
        { label: 'Vergrößern', role: 'zoomIn' },
        { label: 'Verkleinern', role: 'zoomOut' },
        { label: 'Originalgröße', role: 'resetZoom' },
        { type: 'separator' },
        { label: 'Vollbild', role: 'togglefullscreen' }
      ]
    },
    {
      label: 'Hilfe',
      submenu: [
        {
          label: 'Nach Updates suchen …',
          click: async () => {
            if (!app.isPackaged) {
              await dialog.showMessageBox({ title: 'Updates', message: 'Nur in der installierten App' })
              return
            }
            try {
              await autoUpdater.checkForUpdates()
            } catch (err) {
              console.error('Update-Prüfung fehlgeschlagen:', err)
              await dialog.showMessageBox({
                title: 'Updates',
                message: `Update-Prüfung fehlgeschlagen: ${err?.message || err}`
              })
            }
          }
        },
        {
          label: 'Über Korallabor',
          click: () => dialog.showMessageBox({ title: 'Über Korallabor', message: `Korallabor ${app.getVersion()}` })
        }
      ]
    }
  ]
  return Menu.buildFromTemplate(template)
}

function fatal(err) {
  dialog.showErrorBox('Korallabor konnte nicht starten', String(err?.stack || err))
  app.exit(1)
}

// Schließen des Fensters beendet die App vollständig (kein Tray).
app.on('window-all-closed', () => app.quit())
