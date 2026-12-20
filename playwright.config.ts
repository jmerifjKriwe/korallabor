import { mkdtempSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { defineConfig, devices } from '@playwright/test'

const PORT = Number(process.env.E2E_PORT || 3100)
// Eigene Datenbank je Lauf, damit Tests nie das lokale data/ berühren.
const dataDir = mkdtempSync(path.join(os.tmpdir(), 'korallabor-playwright-'))

export default defineConfig({
  testDir: 'e2e/ui',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    trace: 'retain-on-failure'
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'npm run build && node server/index.js',
    url: `http://127.0.0.1:${PORT}`,
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      ...(process.env as Record<string, string>),
      NODE_ENV: 'production',
      PORT: String(PORT),
      KORALLABOR_HOST: '127.0.0.1',
      KORALLABOR_DATA_DIR: dataDir
    }
  }
})
