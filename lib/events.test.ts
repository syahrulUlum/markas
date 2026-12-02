import { expect, test } from 'bun:test'
import { addNote, listEvents, recordEvent } from './events.ts'
import { registerAgent } from './agents.ts'
import { withTestDb } from './test-db.ts'

test('events are newest first and notes touch the agent', async () => {
  await withTestDb(async (db) => {
    const agent = await registerAgent(db, { name: 'raka' })
    await recordEvent(db, { type: 'create', message: 'Tugas dibuat' })
    const note = await addNote(db, 'Menunggu harga', { agent: 'raka' })
    expect(note.agentId).toBe(agent.id)
    expect((await listEvents(db)).map((e) => e.type)).toEqual(['note', 'create'])
  })
})

test('addNote requires a message and listEvents honors a limit', async () => {
  await withTestDb(async (db) => {
    await recordEvent(db, { type: 'create', message: 'Tugas dibuat' })
    await recordEvent(db, { type: 'create', message: 'Tugas dibuat' })
    expect((await listEvents(db, 1)).map((e) => e.message)).toEqual(['Tugas dibuat'])
    await expect(addNote(db, '   ')).rejects.toThrow('Note message is required')
  })
})

test('listEvents orders by created_at then id across imported IDs', async () => {
  await withTestDb(async (db) => {
    await db.execute(
      "INSERT INTO events (id, type, message, created_at) VALUES (5, 'note', 'lama', '2026-12-01T00:00:00.000Z')",
    )
    await db.execute(
      "INSERT INTO events (id, type, message, created_at) VALUES (99, 'note', 'baru', '2026-12-02T00:00:00.000Z')",
    )
    await db.execute(
      "INSERT INTO events (id, type, message, created_at) VALUES (7, 'note', 'baru juga', '2026-12-02T00:00:00.000Z')",
    )
    expect((await listEvents(db)).map((e) => e.message)).toEqual(['baru', 'baru juga', 'lama'])
  })
})
