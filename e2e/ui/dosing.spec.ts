import { expect, test } from '@playwright/test'

test('Dosis buchen aktualisiert die Tagesmenge', async ({ page, request }) => {
  const aquariumId = (await (await request.get('/api/aquariums')).json())[0].id as number
  const created = await request.post('/api/dosing/products', {
    data: { aquarium_id: aquariumId, name: 'E2E KH+', daily_target_ml: 10, doses_per_day: 2, auto_plan: 0 }
  })
  const product = await created.json()

  await page.goto('/dosierung')
  const card = page.locator('.card').filter({ hasText: 'E2E KH+' }).first()
  await card.getByLabel('Menge in ml').fill('5')
  await card.getByRole('button', { name: 'Dosis erfassen' }).click()

  await expect
    .poll(async () => {
      const list = await (await request.get(`/api/aquariums/${aquariumId}/dosing`)).json()
      return list.find((p: { id: number }) => p.id === product.id)?.todayMl
    })
    .toBe(5)
})
