import { expect, test } from 'bun:test'
import { addCalendarEvent, listCalendarEvents } from './calendar.ts'
import { registerAgent } from './agents.ts'
import { addTask } from './tasks.ts'
import { withTestDb } from './test-db.ts'

test('calendar events convert WIB to UTC and validate order', async () => {
  await withTestDb(async (db) => {
    const raka = await registerAgent(db, { name: 'raka' })
    const event = await addCalendarEvent(db, {
      title: 'Rapat', startAt: '2026-12-03 09:00', endAt: '2026-12-03 10:00', agent: 'raka',
    })
    expect(event.startAt).toBe('2026-12-03T02:00:00.000Z')
    expect(event.endAt).toBe('2026-12-03T03:00:00.000Z')
    expect(event.agentId).toBe(raka.id)
    await expect(addCalendarEvent(db, { title: 'X', startAt: '2026-12-03 10:00', endAt: '2026-12-03 09:00' }))
      .rejects.toThrow('endAt must be after startAt')
  })
})

test('calendar range includes the whole Jakarta day', async () => {
  await withTestDb(async (db) => {
    await addCalendarEvent(db, { title: 'Pagi', startAt: '2026-12-03 00:30' })
    await addCalendarEvent(db, { title: 'Malam', startAt: '2026-12-03 23:30' })
    await addCalendarEvent(db, { title: 'Besok', startAt: '2026-12-04 00:00' })
    const day = await listCalendarEvents(db, { from: '2026-12-03', to: '2026-12-03' })
    expect(day.map((e) => e.title)).toEqual(['Pagi', 'Malam'])
  })
})

test('calendar events trim titles, default kind and notes, and link task', async () => {
  await withTestDb(async (db) => {
    const task = await addTask(db, { title: 'Deploy' })
    const event = await addCalendarEvent(db, {
      title: '  Rilis  ', startAt: '2026-12-03 09:00', task: task.id, kind: '   ',
    })
    expect(event.title).toBe('Rilis')
    expect(event.kind).toBe('event')
    expect(event.notes).toBe('')
    expect(event.taskId).toBe(task.id)
    expect(event.agentId).toBeNull()

    await expect(addCalendarEvent(db, { title: '  ', startAt: '2026-12-03 09:00' }))
      .rejects.toThrow('Invalid calendar title')
  })
})
