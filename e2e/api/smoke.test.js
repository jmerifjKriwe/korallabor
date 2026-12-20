import assert from 'node:assert/strict'
import os from 'node:os'
import { after, before, test } from 'node:test'
import { api, startServer } from '../helpers/server.js'

let server
before(async () => {
  server = await startServer()
})
after(async () => {
  await server.stop()
})

test('Server startet und beantwortet /api/aquariums', async () => {
  const { status, body } = await api(server.baseUrl, '/api/aquariums')
  assert.equal(status, 200)
  assert.ok(Array.isArray(body))
})

test('Server lauscht nur auf localhost', async () => {
  const external = Object.values(os.networkInterfaces())
    .flat()
    .find((i) => i && i.family === 'IPv4' && !i.internal)
  if (!external) return // ohne externe Adresse nichts zu prüfen
  await assert.rejects(fetch(`http://${external.address}:${server.port}/api/aquariums`), 'von außen nicht erreichbar')
})
