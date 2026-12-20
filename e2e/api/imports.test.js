import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { csvFixture } from '../fixtures/csv-import.js'
import { api, startServer } from '../helpers/server.js'

let server
let aquariumId

before(async () => {
  server = await startServer()
  aquariumId = (await api(server.baseUrl, '/api/aquariums', { method: 'POST', body: { name: 'E2E Importe' } })).body.id
})

after(async () => {
  await server.stop()
})

test('Labor-Import per Text legt Messwerte mit Quelle lab an', async () => {
  const res = await api(server.baseUrl, `/api/aquariums/${aquariumId}/lab-import`, {
    method: 'POST',
    body: { text: 'KH 7,4 °dKH\nCalcium 432 mg/l\nUnbekannt 5' }
  })
  assert.equal(res.status, 201)
  assert.equal(res.body.inserted, 2)
  assert.ok(res.body.unknown.includes('Unbekannt 5'))

  const labRows = await api(server.baseUrl, `/api/aquariums/${aquariumId}/measurements?source=lab`)
  assert.equal(labRows.body.length, 2)
  assert.deepEqual(
    labRows.body.map((r) => r.parameter_key).sort(),
    ['ca', 'kh']
  )
})

test('CSV-Import: dryRun schreibt nichts, zweiter Import zählt nur Duplikate', async () => {
  const count = async () =>
    (await api(server.baseUrl, `/api/aquariums/${aquariumId}/measurements`)).body.length
  const beforeCount = await count()

  const dry = await api(server.baseUrl, `/api/aquariums/${aquariumId}/import/csv`, {
    method: 'POST',
    body: { text: csvFixture, dryRun: true }
  })
  assert.equal(dry.body.dryRun, true)
  assert.equal(dry.body.rows, 3)
  assert.equal(await count(), beforeCount, 'dryRun verändert nichts')

  const first = await api(server.baseUrl, `/api/aquariums/${aquariumId}/import/csv`, {
    method: 'POST',
    body: { text: csvFixture }
  })
  assert.ok(first.body.inserted > 0)
  assert.equal(first.body.duplicates, 0)
  assert.equal(await count(), beforeCount + first.body.inserted)

  const second = await api(server.baseUrl, `/api/aquariums/${aquariumId}/import/csv`, {
    method: 'POST',
    body: { text: csvFixture }
  })
  assert.equal(second.body.inserted, 0)
  assert.equal(second.body.duplicates, first.body.inserted)
})
