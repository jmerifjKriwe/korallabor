import assert from 'node:assert/strict'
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
