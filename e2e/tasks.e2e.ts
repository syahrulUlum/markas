import { expect, test, type Page } from '@playwright/test'

interface SnapshotLike {
  agents: Array<Record<string, unknown>>
  tasks: Array<Record<string, unknown>>
  dependencies: unknown[]
  calendar: Array<Record<string, unknown>>
  events: unknown[]
  fetchedAt: string
}

function agent(id: string, name: string, orchestrator = false): Record<string, unknown> {
  return {
    id,
    name,
    role: orchestrator ? 'Orchestrator' : 'Anggota',
    harness: 'codex',
    room: orchestrator ? 'markas' : 'bizdev',
    seat: 1,
    color: '#e4572e',
    status: 'working',
    currentTaskId: null,
    isOrchestrator: orchestrator,
    lastSeenAt: new Date().toISOString(),
    createdAt: new Date().toISOString(),
    online: true,
  }
}

function task(id: string, title: string, assignee: string, status: string, dueAt: string | null = null): Record<string, unknown> {
  return {
    id,
    title,
    description: '',
    status,
    assignee,
    priority: 1,
    dueAt,
    createdBy: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    dependsOn: [],
  }
}

function jakartaToday(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
}

async function mockSnapshot(page: Page, getSnapshot: () => SnapshotLike): Promise<void> {
  await page.route('**/api/snapshot', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(getSnapshot()) })
  })
}

test.describe('mobile tasks', () => {
  test.use({ viewport: { width: 375, height: 667 }, hasTouch: true, isMobile: true })

  test('agent filter stays in one horizontal row and the sheet locks the page', async ({ page }) => {
    await page.goto('/#/tugas')
    const chips = page.locator('.toolbar .agent-chip')
    await expect(chips.first()).toBeVisible()
    const tops = await chips.evaluateAll((nodes) =>
      nodes.map((node) => Math.round(node.getBoundingClientRect().top)),
    )
    expect(new Set(tops).size).toBe(1)
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBe(0)

    await page.locator('.list .card').first().click()
    const sheet = page.locator('.sheet')
    await expect(sheet).toBeVisible()
    expect(await page.evaluate(() => document.body.style.overflow)).toBe('hidden')
    expect(await page.evaluate(() => (document.querySelector('.topbar') as HTMLElement).inert)).toBe(true)
    expect(await page.evaluate(() => (document.querySelector('.bottomnav') as HTMLElement).inert)).toBe(true)

    await sheet.locator('.close').click()
    await expect(sheet).toHaveCount(0)
    expect(await page.evaluate(() => document.body.style.overflow)).toBe('')
    expect(await page.evaluate(() => (document.querySelector('.topbar') as HTMLElement).inert)).toBe(false)
  })
})

test('desktop tasks show an empty message when the selected agent has no matching tasks', async ({ page }) => {
  let phase = 1
  const snapshot = (): SnapshotLike => {
    const raka = agent('agent-raka', 'raka')
    const bos = agent('agent-bos', 'bos', true)
    const tasks =
      phase === 1
        ? [
            task('task-one', 'Tugas raka', raka.id as string, 'doing'),
            task('task-two', 'Tugas bos', bos.id as string, 'todo'),
          ]
        : [
            task('task-one', 'Tugas bos', bos.id as string, 'doing'),
            task('task-two', 'Tugas bos', bos.id as string, 'todo'),
          ]
    return {
      agents: [bos, raka],
      tasks,
      dependencies: [],
      calendar: [],
      events: [],
      fetchedAt: new Date().toISOString(),
    }
  }
  await mockSnapshot(page, snapshot)
  await page.goto('/#/tugas')
  const rakaChip = page.locator('.toolbar .agent-chip', { hasText: 'raka' })
  await expect(rakaChip).toBeVisible()
  await rakaChip.click()
  await expect(page.locator('.kanban')).toBeVisible()

  phase = 2
  const empty = page.locator('main .empty-box:not(.mobile-only)')
  await expect(empty).toBeVisible({ timeout: 8_000 })
  await expect(empty).toContainText('Tidak ada tugas yang cocok')
  await expect(page.locator('.kanban')).toHaveCount(0)
})

test('calendar shows overdue tasks and the event kind', async ({ page }) => {
  const today = jakartaToday()
  const eventStart = new Date(`${today}T09:00:00+07:00`).toISOString()
  const yesterday = new Date(Date.parse(`${today}T00:00:00+07:00`) - 86_400_000).toISOString()
  const raka = agent('agent-raka', 'raka')
  const snapshot: SnapshotLike = {
    agents: [raka],
    tasks: [task('task-late', 'Tugas terlambat', raka.id as string, 'blocked', yesterday)],
    dependencies: [],
    calendar: [
      {
        id: 'event-deadline',
        title: 'Batas verifikasi',
        startAt: eventStart,
        endAt: null,
        agentId: raka.id,
        taskId: null,
        kind: 'deadline',
        notes: '',
      },
    ],
    events: [],
    fetchedAt: new Date().toISOString(),
  }
  await mockSnapshot(page, () => snapshot)
  await page.goto('/#/kalender')

  const overdue = page.locator('.overdue .overdue-item')
  await expect(overdue).toHaveCount(1)
  await expect(overdue).toContainText('Tugas terlambat')

  const eventTile = page.locator('.week .item[data-kind="event"]').first()
  await expect(eventTile.locator('.item-kind')).toContainText(/deadline/i)
  await eventTile.click()
  await expect(page.locator('.sheet')).toContainText('deadline')
  await page.locator('.sheet .close').click()
  await expect(page.locator('.sheet')).toHaveCount(0)

  await page.locator('.overdue .overdue-item').click()
  await expect(page.locator('.sheet')).toContainText('Tugas terlambat')
})
