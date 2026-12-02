import { expect, test } from 'bun:test'
import { getSnapshot } from './snapshot.ts'
import { withTestDb } from '../lib/test-db.ts'
import { registerAgent, setAgentStatus } from '../lib/agents.ts'
import { addTask, setTaskStatus } from '../lib/tasks.ts'

test('empty database returns empty arrays', async () => {
  await withTestDb(async (db) => {
    const snapshot = await getSnapshot(db)
    expect(snapshot).toMatchObject({ agents: [], tasks: [], dependencies: [], calendar: [], events: [] })
    expect(Date.parse(snapshot.fetchedAt)).not.toBeNaN()
  })
})

test('stale and explicitly offline agents are offline', async () => {
  await withTestDb(async (db) => {
    await registerAgent(db, { name: 'old' })
    await registerAgent(db, { name: 'gone' })
    await setAgentStatus(db, 'gone', 'offline')
    expect((await getSnapshot(db)).agents.find((a) => a.name === 'gone')!.online).toBe(false)
    const later = new Date(Date.now() + 11 * 60_000)
    expect((await getSnapshot(db, later)).agents.find((a) => a.name === 'old')!.online).toBe(false)
  })
})

test('only one hundred done tasks are returned', async () => {
  await withTestDb(async (db) => {
    for (let i = 0; i < 105; i++) {
      const task = await addTask(db, { title: `T${i}` })
      await setTaskStatus(db, task.id, 'done')
    }
    const open = await addTask(db, { title: 'open' })
    const snapshot = await getSnapshot(db)
    expect(snapshot.tasks.filter((task) => task.status === 'done')).toHaveLength(100)
    expect(snapshot.tasks.some((task) => task.id === open.id)).toBe(true)
  })
}, 30_000)
