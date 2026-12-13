import { expect, test } from '@playwright/test'

test('calendar counters match the seven-day grid', async ({ page }) => {
  await page.goto('/#/kalender')

  const columns = page.locator('.week .column')
  await expect(columns).toHaveCount(7)
  await expect(columns.first()).toHaveAttribute('data-today', 'true')

  const heading = (await page.locator('.week-range').textContent())?.trim() ?? ''
  expect(heading).toMatch(/^\d{1,2} .+ – \d{1,2} .+$/)
  const firstDay = (await columns.first().locator('.col-num').textContent())?.trim() ?? ''
  expect(heading.startsWith(firstDay)).toBe(true)

  const grid = await columns.evaluateAll((nodes) => {
    const kinds = nodes.flatMap((node) =>
      [...node.querySelectorAll('.item')].map((item) => item.getAttribute('data-kind')),
    )
    return {
      agenda: kinds.filter((kind) => kind === 'event').length,
      due: kinds.filter((kind) => kind === 'due').length,
    }
  })
  const kpi = await page.locator('.page-kpis .kpi').evaluateAll((nodes) =>
    Object.fromEntries(
      nodes.map((node) => {
        const label = node.textContent?.trim().split(/\s+/).slice(1).join(' ') ?? ''
        return [label, Number(node.querySelector('b')?.textContent ?? '0')]
      }),
    ),
  )

  expect(kpi.agenda).toBe(grid.agenda)
  expect(kpi.tenggat).toBe(grid.due)
})
