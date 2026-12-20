import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { api, startServer } from '../helpers/server.js'

let server
let aquariumId

before(async () => {
  server = await startServer()
  const res = await api(server.baseUrl, '/api/aquariums', {
    method: 'POST',
    body: { name: 'E2E Messungen', volume_liters: 200 }
  })
  assert.equal(res.status, 201)
  aquariumId = res.body.id
})

after(async () => {
  await server.stop()
})

test('Messwerte landen in der Übersicht, Relationswerte werden berechnet', async () => {
  const posted = await api(server.baseUrl, `/api/aquariums/${aquariumId}/measurements`, {
    method: 'POST',
    body: {
      entries: [
        { parameter_key: 'ca', value: 420 },
        { parameter_key: 'mg', value: 1300 },
        { parameter_key: 'kh', value: 7.5 }
      ]
    }
  })
  assert.equal(posted.status, 201)
  assert.equal(posted.body.inserted, 3)

  const ov = await api(server.baseUrl, `/api/aquariums/${aquariumId}/overview`)
  assert.equal(ov.status, 200)
  const ca = ov.body.parameters.find((p) => p.key === 'ca')
  assert.equal(ca.last.value, 420)
  const rel = ov.body.parameters.find((p) => p.key === 'rel_mg_ca')
  assert.ok(Math.abs(rel.last.value - 1300 / 420) < 1e-6, 'Mg/Ca-Verhältnis wird aus den Messwerten berechnet')
  assert.equal(ov.body.recent.length, 3)

  const caRows = await api(server.baseUrl, `/api/aquariums/${aquariumId}/measurements?parameter=ca`)
  assert.equal(caRows.body.length, 1)
  assert.equal(caRows.body[0].value, 420)
})
