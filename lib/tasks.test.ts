import { expect, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { listAgents, registerAgent } from './agents.ts'
import { createDb, migrate } from './db.ts'
import { addDependency, addTask, assignTask, claimTask, getTask, listTasks, setTaskStatus } from './tasks.ts'
import { addNote, listEvents } from './events.ts'
import { withTestDb } from './test-db.ts'

test('addTask parses WIB due dates and rejects unknown assignees', async () => {
  await withTestDb(async (db) => {
    await registerAgent(db, { name: 'raka' })
    const task = await addTask(db, { title: 'Cari tender', assignee: 'raka', dueAt: '2026-12-05 17:00' })
    expect(task.status).toBe('todo')
    expect(task.dueAt).toBe('2026-12-05T10:00:00.000Z')
    await expect(addTask(db, { title: 'X', assignee: 'nobody' })).rejects.toThrow('Unknown agent: nobody')
  })
})

test('claim warns about open dependencies but still proceeds', async () => {
  await withTestDb(async (db) => {
    await registerAgent(db, { name: 'raka' })
    const first = await addTask(db, { title: 'Riset' })
    const second = await addTask(db, { title: 'Kirim' })
    await addDependency(db, second.id, first.id)
    const claimed = await claimTask(db, second.id, 'raka')
    expect(claimed.task.status).toBe('doing')
    expect(claimed.task.assignee).not.toBeNull()
    expect(claimed.warnings).toEqual([`Menunggu ${first.id}`])
  })
})

test('claim refuses a task held by someone else and self-dependency fails', async () => {
  await withTestDb(async (db) => {
    await registerAgent(db, { name: 'raka' })
    await registerAgent(db, { name: 'sekar' })
    const task = await addTask(db, { title: 'Riset' })
    await assignTask(db, task.id, 'raka')
    await expect(claimTask(db, task.id, 'sekar')).rejects.toThrow('Task already held by raka')
    await expect(addDependency(db, task.id, task.id)).rejects.toThrow('A task cannot depend on itself')
  })
})

test('concurrent claims from two clients: exactly one wins', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'markas-claim-'))
  const url = `file:${join(dir, 'test.db').replaceAll('\\', '/')}`
  const first = createDb(url)
  const second = createDb(url)
  try {
    await migrate(first)
    await registerAgent(first, { name: 'raka' })
    await registerAgent(first, { name: 'sekar' })
    const task = await addTask(first, { title: 'Riset' })

    const results = await Promise.allSettled([
      claimTask(first, task.id, 'raka'),
      claimTask(second, task.id, 'sekar'),
    ])

    const fulfilled = results.filter((result) => result.status === 'fulfilled')
    const rejected = results.filter((result) => result.status === 'rejected')
    expect(fulfilled).toHaveLength(1)
    expect(rejected).toHaveLength(1)
    if (rejected[0].status === 'rejected') {
      expect(String(rejected[0].reason)).toContain('Task already held by')
    }
    const claimed = await getTask(first, task.id)
    expect(claimed.status).toBe('doing')
    expect(claimed.assignee).not.toBeNull()
  } finally {
    first.close()
    second.close()
    for (let attempt = 0; ; attempt++) {
      try {
        rmSync(dir, { recursive: true, force: true })
        break
      } catch (error) {
        if (attempt === 169) throw error
        Bun.gc(true)
        await Bun.sleep(25)
      }
    }
  }
})

test('explicit blocked and done statuses are recorded', async () => {
  await withTestDb(async (db) => {
    const task = await addTask(db, { title: 'Riset' })
    expect((await setTaskStatus(db, task.id, 'blocked')).status).toBe('blocked')
    expect((await setTaskStatus(db, task.id, 'done')).status).toBe('done')
    const types = (await listEvents(db)).map((e) => e.type)
    expect(types.filter((t) => t === 'status')).toHaveLength(2)
  })
})

test('listTasks filters by agent and status and includes dependencies', async () => {
  await withTestDb(async (db) => {
    await registerAgent(db, { name: 'raka' })
    const a = await addTask(db, { title: 'A', assignee: 'raka' })
    await addTask(db, { title: 'B' })
    await addTask(db, { title: 'C' })
    await addDependency(db, a.id, (await addTask(db, { title: 'D' })).id)
    expect((await listTasks(db, { agent: 'raka' })).map((t) => t.title)).toEqual(['A'])
    expect((await listTasks(db, { status: 'todo' }))).toHaveLength(4)
  })
})

test('listTasks with an agent filter refreshes that agent heartbeat', async () => {
  await withTestDb(async (db) => {
    await registerAgent(db, { name: 'raka' })
    await db.execute("UPDATE agents SET last_seen_at = '2026-01-01T00:00:00.000Z' WHERE name = 'raka'")
    await listTasks(db, { agent: 'raka' })
    const [agent] = await listAgents(db)
    expect(agent.lastSeenAt).not.toBe('2026-01-01T00:00:00.000Z')
  })
})

test('addTask validates title, priority, and createdBy', async () => {
  await withTestDb(async (db) => {
    await registerAgent(db, { name: 'raka' })
    await expect(addTask(db, { title: '   ' })).rejects.toThrow('Invalid task title')
    await expect(addTask(db, { title: 'x'.repeat(121) })).rejects.toThrow('Invalid task title')
    await expect(addTask(db, { title: 'ok', priority: 1.5 })).rejects.toThrow('Invalid task priority')
    await expect(addTask(db, { title: 'ok', createdBy: 'nobody' })).rejects.toThrow('Unknown agent: nobody')
    const task = await addTask(db, { title: 'x'.repeat(120), createdBy: 'raka' })
    expect(task.priority).toBe(0)
    expect(task.createdBy).not.toBeNull()
  })
})

test('assign records the giver and the same agent may claim', async () => {
  await withTestDb(async (db) => {
    const raka = await registerAgent(db, { name: 'raka' })
    const sekar = await registerAgent(db, { name: 'sekar' })
    const task = await addTask(db, { title: 'Riset' })
    const assigned = await assignTask(db, task.id, 'raka', 'sekar')
    expect(assigned.assignee).toBe(raka.id)
    const [event] = await listEvents(db)
    expect([event.type, event.message, event.agentId]).toEqual(['assign', 'Ditugaskan ke raka', sekar.id])
    const claimed = await claimTask(db, task.id, 'raka')
    expect(claimed.warnings).toEqual([])
    expect(claimed.task.status).toBe('doing')
  })
})

test('task refs resolve by unique prefix and report unknown refs', async () => {
  await withTestDb(async (db) => {
    const task = await addTask(db, { title: 'Riset' })
    expect((await getTask(db, task.id.slice(0, 6))).id).toBe(task.id)
    await expect(getTask(db, 'zzzzzz')).rejects.toThrow('Unknown task: zzzzzz')
  })
})

test('listTasks orders open by priority then done by updated and notes resolve tasks', async () => {
  await withTestDb(async (db) => {
    const low = await addTask(db, { title: 'low' })
    const high = await addTask(db, { title: 'high', priority: 5 })
    const done = await addTask(db, { title: 'done' })
    await setTaskStatus(db, done.id, 'done')
    expect((await listTasks(db)).map((task) => task.title)).toEqual(['high', 'low', 'done'])
    expect(low.id).not.toBe(high.id)
    const note = await addNote(db, 'Menunggu harga', { task: high.id.slice(0, 6) })
    expect(note.taskId).toBe(high.id)
  })
})

test('dependencies are returned and inserting the same one twice is a no-op', async () => {
  await withTestDb(async (db) => {
    const first = await addTask(db, { title: 'Riset' })
    const second = await addTask(db, { title: 'Kirim' })
    await addDependency(db, second.id, first.id)
    await addDependency(db, second.id, first.id)
    expect((await getTask(db, second.id)).dependsOn).toEqual([first.id])
    expect((await listTasks(db)).find((task) => task.id === second.id)!.dependsOn).toEqual([first.id])
  })
})
