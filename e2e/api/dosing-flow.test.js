import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { api, startServer } from '../helpers/server.js'

let server
let aquariumId

before(async () => {
  server = await startServer()
  aquariumId = (await api(server.baseUrl, '/api/aquariums', { method: 'POST', body: { name: 'E2E Dosierung' } })).body
    .id
  await api(server.baseUrl, `/api/aquariums/${aquariumId}/parameters/kh`, {
    method: 'PUT',
    body: { corridor_min: 6.5, corridor_max: 8 }
  })
})

after(async () => {
  await server.stop()
})

test('gebuchte Dosis erscheint in Tagesmenge, Vorschlag lässt sich übernehmen', async () => {
  const created = await api(server.baseUrl, '/api/dosing/products', {
    method: 'POST',
    body: {
      aquarium_id: aquariumId,
      name: 'E2E KH+',
      daily_target_ml: 10,
      doses_per_day: 2,
      auto_plan: 0,
      links: [{ parameter_key: 'kh', effect_per_ml: 0.05 }]
    }
  })
  assert.equal(created.status, 201)
  const productId = created.body.id

  const entry = await api(server.baseUrl, `/api/dosing/products/${productId}/entries`, {
    method: 'POST',
    body: { amount_ml: 5 }
  })
  assert.equal(entry.status, 201)

  const dosing = await api(server.baseUrl, `/api/aquariums/${aquariumId}/dosing`)
  const product = dosing.body.find((p) => p.id === productId)
  assert.equal(product.todayMl, 5)
  assert.equal(product.perDose, 5)

  await api(server.baseUrl, `/api/aquariums/${aquariumId}/measurements`, {
    method: 'POST',
    body: { entries: [{ parameter_key: 'kh', value: 9.6 }] }
  })
  const suggestions = await api(server.baseUrl, `/api/aquariums/${aquariumId}/suggestions`)
  const suggestion = suggestions.body.find((s) => s.productId === productId)
  assert.equal(suggestion.severity, 'high')

  const applied = await api(server.baseUrl, `/api/dosing/products/${productId}/apply-suggestion`, {
    method: 'POST',
    body: { daily_target_ml: 0, pauseDays: 2 }
  })
  assert.equal(applied.body.daily_target_ml, 0)
  assert.ok(applied.body.paused_until > new Date().toISOString(), 'Pause liegt in der Zukunft')
})

test('Auto-Plan bucht Dose nur einmal', async () => {
  const created = await api(server.baseUrl, '/api/dosing/products', {
    method: 'POST',
    body: { aquarium_id: aquariumId, name: 'E2E Auto', daily_target_ml: 4, doses_per_day: 1, auto_plan: 1 }
  })
  const productId = created.body.id
  const planCount = async () => {
    const dosing = await api(server.baseUrl, `/api/aquariums/${aquariumId}/dosing`)
    return dosing.body.find((p) => p.id === productId).recentEntries.filter((e) => e.note === 'Plan').length
  }
  const first = await planCount()
  assert.equal(first, 1, 'heutiger Plan-Slot wird gebucht')
  assert.equal(await planCount(), first, 'erneuter Abruf bucht nichts doppelt')
})
