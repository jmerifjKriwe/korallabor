import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, before, test } from 'node:test'
import { startServer } from '../helpers/server.js'

let server
let distDir

before(async () => {
  distDir = mkdtempSync(path.join(os.tmpdir(), 'korallabor-dist-'))
  writeFileSync(path.join(distDir, 'index.html'), '<html>erste Version</html>')
  server = await startServer({ env: { NODE_ENV: 'production', KORALLABOR_DIST: distDir } })
})

after(async () => {
  await server.stop()
  rmSync(distDir, { recursive: true, force: true })
})

test('SPA-Fallback liefert index.html aus dem Speicher statt von der Platte', async () => {
  const first = await fetch(`${server.baseUrl}/dashboard`)
  assert.equal(first.status, 200)
  assert.match(first.headers.get('content-type'), /text\/html/)
  assert.equal(await first.text(), '<html>erste Version</html>')

  // Die Datei wird nach dem Start nicht erneut gelesen: der Server läuft mit dem Stand von Start.
  writeFileSync(path.join(distDir, 'index.html'), '<html>zweite Version</html>')
  const second = await fetch(`${server.baseUrl}/dashboard`)
  assert.equal(await second.text(), '<html>erste Version</html>')
})
