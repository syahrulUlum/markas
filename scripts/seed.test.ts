import { expect, test } from 'bun:test'
import { listAgents } from '../lib/agents.ts'
import { listCalendarEvents } from '../lib/calendar.ts'
import { listEvents } from '../lib/events.ts'
import { listTasks } from '../lib/tasks.ts'
import { withTestDb } from '../lib/test-db.ts'
import { seedDemo } from './seed.ts'

test('seedDemo populates all four divisions and is idempotent on repeat runs', async () => {
  await withTestDb(async (db) => {
    const first = await seedDemo(db)
    expect(first.agentsAdded).toBeGreaterThanOrEqual(8)
    expect(first.tasksAdded).toBeGreaterThanOrEqual(5)

    const agents = await listAgents(db)
    const rooms = new Set(agents.map((agent) => agent.room))
    expect(rooms.has('bizdev')).toBe(true)
    expect(rooms.has('keuangan')).toBe(true)
    expect(rooms.has('studio')).toBe(true)
    expect(rooms.has('riset')).toBe(true)
    expect(agents.some((agent) => agent.isOrchestrator)).toBe(true)

    const second = await seedDemo(db)
    expect(second.tasksAdded).toBe(0)
    expect(second.eventsAdded).toBe(0)
    expect(second.notesAdded).toBe(0)

    expect((await listAgents(db)).length).toBe(agents.length)
    expect((await listTasks(db)).length).toBe(first.tasksAdded)
    expect((await listCalendarEvents(db)).length).toBe(first.eventsAdded)
    expect((await listEvents(db, 100)).filter((event) => event.type === 'note').length).toBe(
      first.notesAdded,
    )
  })
})
