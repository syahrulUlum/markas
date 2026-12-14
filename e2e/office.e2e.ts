import { expect, test, type Page } from '@playwright/test'

// Collect real runtime failures so a broken scene cannot pass as "rendered".
function trackErrors(page: Page): string[] {
  const errors: string[] = []
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  page.on('pageerror', (error) => errors.push(error.message))
  return errors
}

// Read the WebGL buffer right after a rendered frame: a blank canvas must not pass
// just because the HTML label overlay still works.
async function canvasPixels(page: Page): Promise<{ opaqueRatio: number; distinctColors: number }> {
  return page.evaluate(
    () =>
      new Promise<{ opaqueRatio: number; distinctColors: number }>((resolve) => {
        const gl = document.querySelector('canvas')?.getContext('webgl2')
        if (!gl) return resolve({ opaqueRatio: 0, distinctColors: 0 })
        // The resize handler re-renders synchronously, so the buffer is readable
        // in the same task even with preserveDrawingBuffer off.
        window.dispatchEvent(new Event('resize'))
        const w = gl.drawingBufferWidth
        const h = gl.drawingBufferHeight
        const px = new Uint8Array(w * h * 4)
        gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px)
        let opaque = 0
        const colors = new Set<string>()
        for (let i = 0; i < px.length; i += 4) {
          if (px[i + 3] === 0) continue
          opaque++
          colors.add(`${px[i] >> 4},${px[i + 1] >> 4},${px[i + 2] >> 4}`)
        }
        resolve({ opaqueRatio: opaque / (w * h), distinctColors: colors.size })
      }),
  )
}

test('overview renders the 3D office and keeps the orchestrator visible', async ({ page }) => {
  const errors = trackErrors(page)
  await page.goto('/')

  await expect(page.locator('canvas')).toBeVisible()
  await expect(page.locator('.loading')).toHaveCount(0)
  expect(
    await page.evaluate(() => Boolean(document.querySelector('canvas')?.getContext('webgl2'))),
  ).toBe(true)

  const pixels = await canvasPixels(page)
  expect(pixels.opaqueRatio).toBeGreaterThan(0.2)
  expect(pixels.distinctColors).toBeGreaterThan(50)

  const boss = page.locator('.agent-label[data-orchestrator="true"]')
  await expect(boss).toBeVisible()
  await expect(boss).toContainText('bos')
  // Labels are placed by projecting 3D coordinates, so a transform proves the scene drew.
  await expect(boss).toHaveAttribute('style', /translate\(/)

  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBe(0)
  expect(errors).toEqual([])
})

test('switching rooms focuses the matching agents without breaking the scene', async ({ page }) => {
  const errors = trackErrors(page)
  await page.goto('/')
  await expect(page.locator('canvas')).toBeVisible()

  await page.getByRole('button', { name: 'Studio' }).click()
  await expect(page.getByRole('button', { name: 'Studio' })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('.agent-label[data-orchestrator="false"]:visible').first()).toBeVisible()

  await page.getByRole('button', { name: 'Direksi' }).click()
  await expect(page.getByRole('button', { name: 'Direksi' })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('.agent-label[data-orchestrator="true"]')).toBeVisible()
  await expect(page.locator('.agent-label[data-orchestrator="false"]:visible')).toHaveCount(0)

  expect(errors).toEqual([])
})

test('zoom controls respond without breaking the scene', async ({ page }) => {
  const errors = trackErrors(page)
  await page.goto('/')
  await expect(page.locator('canvas')).toBeVisible()

  await page.getByRole('button', { name: 'Perbesar' }).click()
  await page.getByRole('button', { name: 'Perkecil' }).click()
  await page.getByRole('button', { name: 'Atur ulang tampilan' }).click()

  await expect(page.locator('.agent-label[data-orchestrator="true"]')).toBeVisible()
  expect(errors).toEqual([])
})

test('agent sheet traps focus and restores it on close', async ({ page }) => {
  const errors = trackErrors(page)
  await page.goto('/')

  const boss = page.locator('.agent-label[data-orchestrator="true"]')
  await expect(boss).toBeVisible()
  await boss.click()

  const sheet = page.locator('.sheet')
  const close = sheet.locator('.close')
  await expect(sheet).toBeVisible()
  await expect(close).toBeFocused()

  await page.keyboard.press('Tab')
  await expect(close).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  await expect(close).toBeFocused()

  await page.keyboard.press('Escape')
  await expect(sheet).toHaveCount(0)
  await expect(boss).toBeFocused()
  expect(errors).toEqual([])
})

test.describe('mobile', () => {
  test.use({ viewport: { width: 375, height: 667 }, hasTouch: true, isMobile: true })

  test('opens on Direksi, offers Semua, and scrolls the room bar without page overflow', async ({ page }) => {
    const errors = trackErrors(page)
    await page.goto('/')

    await expect(page.locator('canvas')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Direksi' })).toHaveAttribute('aria-pressed', 'true')
    const bossLabel = page.locator('.agent-label[data-orchestrator="true"]')
    await expect(bossLabel).toBeVisible()
    const labelHeight = await bossLabel.evaluate((el) => el.getBoundingClientRect().height)
    expect(Math.round(labelHeight)).toBeGreaterThanOrEqual(44)

    const rooms = page.locator('.rooms')
    const bar = await rooms.evaluate((element) => ({
      scrollWidth: element.scrollWidth,
      clientWidth: element.clientWidth,
      whiteSpace: getComputedStyle(element).flexWrap,
    }))
    expect(bar.whiteSpace).toBe('nowrap')
    expect(bar.scrollWidth).toBeGreaterThan(bar.clientWidth)

    await page.getByRole('button', { name: 'Semua' }).click()
    await expect(page.getByRole('button', { name: 'Semua' })).toHaveAttribute('aria-pressed', 'true')
    await expect(page.locator('.mission-toggle')).toBeVisible()

    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBe(0)
    expect(errors).toEqual([])
  })
})
