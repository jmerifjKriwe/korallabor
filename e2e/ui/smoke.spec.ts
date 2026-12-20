import { expect, test } from '@playwright/test'

test('App lädt und zeigt die Übersicht', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Übersicht' })).toBeVisible()
})
