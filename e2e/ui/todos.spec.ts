import { expect, test } from '@playwright/test'

function plusDays(day: string, days: number) {
  const d = new Date(`${day}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

test('Aufgabe abhaken verschiebt den Termin', async ({ page, request }) => {
  const aquariumId = (await (await request.get('/api/aquariums')).json())[0].id as number
  const today = (await (await request.get(`/api/aquariums/${aquariumId}/overview`)).json()).today as string
  const created = await request.post(`/api/aquariums/${aquariumId}/todos`, {
    data: { title: 'E2E Wasserwechsel', rhythm: 'weekly', mode: 'interval', next_due_at: today }
  })
  const todo = await created.json()

  await page.goto('/aufgaben')
  const card = page.locator('.card').filter({ hasText: 'E2E Wasserwechsel' }).first()
  await card.getByRole('button', { name: '✓ Erledigt' }).click()

  await expect
    .poll(async () => {
      const list = await (await request.get(`/api/aquariums/${aquariumId}/todos`)).json()
      return list.find((t: { id: number }) => t.id === todo.id)?.next_due_at
    })
    .toBe(plusDays(today, 7))
  await expect(card.getByRole('button', { name: '✓ Erledigt' })).toHaveCount(0)
})
