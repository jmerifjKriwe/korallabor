import { spawn } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'

const repoRoot = path.resolve(import.meta.dirname, '../..')

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer()
    srv.once('error', reject)
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address()
      srv.close(() => resolve(port))
    })
  })
}

// Startet den echten Server als Kindprozess mit eigener SQLite-Datei und eigenem Port.
export async function startServer({ dataDir, env = {} } = {}) {
  const dir = dataDir ?? mkdtempSync(path.join(os.tmpdir(), 'korallabor-e2e-'))
  const port = await freePort()
  const child = spawn(process.execPath, ['server/index.js'], {
    cwd: repoRoot,
    env: {
      ...process.env,
      PORT: String(port),
      KORALLABOR_HOST: '127.0.0.1',
      KORALLABOR_DATA_DIR: dir,
      NODE_ENV: 'test',
      ...env
    },
    stdio: ['ignore', 'pipe', 'pipe']
  })
  let output = ''
  child.stdout.on('data', (d) => (output += d))
  child.stderr.on('data', (d) => (output += d))

  const baseUrl = `http://127.0.0.1:${port}`
  const deadline = Date.now() + 10_000
  for (;;) {
    if (child.exitCode != null) throw new Error(`Server sofort beendet (${child.exitCode}):\n${output}`)
    try {
      if ((await fetch(`${baseUrl}/api/aquariums`)).ok) break
    } catch {
      // Server lauscht noch nicht - weiter warten.
    }
    if (Date.now() > deadline) {
      child.kill()
      throw new Error(`Server nach 10 s nicht bereit:\n${output}`)
    }
    await new Promise((r) => setTimeout(r, 50))
  }

  return {
    baseUrl,
    port,
    dataDir: dir,
    stop: () =>
      new Promise((resolve) => {
        if (child.exitCode != null) return resolve()
        child.once('exit', resolve)
        // Ist das Kind zwischen Prüfung und kill schon beendet, kommt kein exit mehr.
        if (!child.kill()) resolve()
      })
  }
}

export async function api(baseUrl, urlPath, { method = 'GET', body } = {}) {
  const res = await fetch(`${baseUrl}${urlPath}`, {
    method,
    headers: body === undefined ? undefined : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body)
  })
  return { status: res.status, body: await res.json() }
}
