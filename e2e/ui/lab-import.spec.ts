import { expect, test } from '@playwright/test'

test('Laboranalyse per Text importieren', async ({ page }) => {
  await page.goto('/messung/neu')
  await page.getByRole('button', { name: 'Labor-Import' }).click()
  await page.locator('#lab-text').fill('KH 7,4 °dKH\nCalcium 432 mg/l')

  await page.getByRole('button', { name: 'Prüfen' }).click()
  const khRow = page.locator('table.tbl tr', { hasText: 'KH · Karbonathärte' })
  await expect(khRow).toContainText('7,4')

  await page.getByRole('button', { name: /Importieren/ }).click()
  await expect(page.getByText(/2 Laborwerte/)).toBeVisible()
  await page.getByRole('button', { name: 'Fertig' }).click()
  await expect(page).toHaveURL(/\/messungen/)
  const table = page.locator('table.tbl').first()
  await expect(table).toContainText('7,4')
  await expect(table).toContainText('Labor')
})
