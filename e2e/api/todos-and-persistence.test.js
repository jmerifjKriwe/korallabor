import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { api, startServer } from '../helpers/server.js'

let server
let aquariumId
let today

before(async () => {
  server = await startServer()
  aquariumId = (await api(server.baseUrl, '/api/aquariums', { method: 'POST', body: { name: 'E2E Aufgaben' } })).body.id
  today = (await api(server.baseUrl, `/api/aquariums/${aquariumId}/overview`)).body.today
})

after(async () => {
  await server.stop()
})

function plusDays(day, days) {
  const d = new Date(`${day}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

test('Aufgabe abhaken setzt das nächste Fälligkeitsdatum', async () => {
  const created = await api(server.baseUrl, `/api/aquariums/${aquariumId}/todos`, {
    method: 'POST',
    body: { title: 'E2E Wasserwechsel', rhythm: 'weekly', mode: 'interval', next_due_at: today }
  })
  assert.equal(created.status, 201)

  const done = await api(server.baseUrl, `/api/todos/${created.body.id}/complete`, { method: 'POST' })
  assert.equal(done.body.next_due_at, plusDays(today, 7))
  assert.equal(done.body.last_done_at, today)
  assert.equal(done.body.done_count, 1)
})

test('Daten überleben einen Server-Neustart', async () => {
  const first = await startServer()
  await api(first.baseUrl, '/api/aquariums', { method: 'POST', body: { name: 'Persistenz-Test' } })
  await first.stop()

  const second = await startServer({ dataDir: first.dataDir })
  try {
    const list = await api(second.baseUrl, '/api/aquariums')
    assert.ok(list.body.some((a) => a.name === 'Persistenz-Test'))
  } finally {
    await second.stop()
  }
})
