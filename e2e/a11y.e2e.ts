import { expect, test } from '@playwright/test'

test('routes update title, skip link focuses main, and office has a level-one heading', async ({
  page,
}) => {
  await page.goto('/')
  await expect(page).toHaveTitle('Kantor — Markas')
  await expect(page.locator('h1', { hasText: 'Kantor' })).toHaveCount(1)

  await page.keyboard.press('Tab')
  const skip = page.locator('.skip-link')
  await expect(skip).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.locator('main')).toBeFocused()

  await page.locator('.topnav button', { hasText: 'Tugas' }).evaluate((button) => {
    (button as HTMLElement).click()
  })
  await expect(page).toHaveTitle('Tugas — Markas')
  await expect(page.getByRole('heading', { level: 1, name: 'Tugas' })).toBeVisible()
  await expect(page.locator('main')).toBeFocused()
  expect(await page.evaluate(() => window.scrollY)).toBe(0)
  const headingTop = await page
    .getByRole('heading', { level: 1, name: 'Tugas' })
    .evaluate((element) => element.getBoundingClientRect().top)
  const headerBottom = await page
    .locator('.topbar')
    .evaluate((element) => element.getBoundingClientRect().bottom)
  expect(headingTop).toBeGreaterThanOrEqual(headerBottom)

  await page.locator('.topnav button', { hasText: 'Aktivitas' }).evaluate((button) => {
    (button as HTMLElement).click()
  })
  await expect(page).toHaveTitle('Aktivitas — Markas')
  await expect(page.locator('main')).toBeFocused()
})
