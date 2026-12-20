import { expect, test } from '@playwright/test'

async function firstAquariumId(request: import('@playwright/test').APIRequestContext) {
  const res = await request.get('/api/aquariums')
  return (await res.json())[0].id as number
}

test('Messwert erscheint als Kachel auf der Übersicht', async ({ page, request }) => {
  const id = await firstAquariumId(request)
  await request.post(`/api/aquariums/${id}/measurements`, {
    data: { entries: [{ parameter_key: 'kh', value: 7.5 }] }
  })

  await page.goto('/')
  const tile = page.locator('button.param-tile', { hasText: 'KH · Karbonathärte' })
  await expect(tile).toContainText('7,5')
})

test('Messung übers Formular eintragen', async ({ page }) => {
  await page.goto('/messung/neu')
  await page.locator('#v-kh').fill('8,1')
  await page.getByRole('button', { name: 'Speichern' }).click()

  await expect(page).toHaveURL(/\/messungen/)
  await expect(page.locator('table.tbl').first()).toContainText('8,1')
})
