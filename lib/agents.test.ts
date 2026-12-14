import { expect, test } from 'bun:test'
import { getAgentByName, listAgents, registerAgent, setAgentStatus } from './agents.ts'
import { withTestDb } from './test-db.ts'

test('register normalizes, is idempotent, and starts idle online', async () => {
  await withTestDb(async (db) => {
    const first = await registerAgent(db, { name: 'Raka', role: 'cari tender', room: 'bizdev' })
    expect(first.name).toBe('raka')
    expect(first.id).toHaveLength(10)
    expect(first.status).toBe('idle')
    expect(first.online).toBe(true)
    const second = await registerAgent(db, { name: 'raka', role: 'sales' })
    expect(second.id).toBe(first.id)
    expect(second.role).toBe('sales')
    expect(await listAgents(db)).toHaveLength(1)
  })
})

test('seats fill per room starting at one', async () => {
  await withTestDb(async (db) => {
    const a = await registerAgent(db, { name: 'a', room: 'bizdev' })
    const b = await registerAgent(db, { name: 'b', room: 'bizdev' })
    const c = await registerAgent(db, { name: 'c', room: 'studio' })
    expect([a.seat, b.seat, c.seat]).toEqual([1, 2, 1])
  })
})

test('status changes heartbeat, task, and offline state', async () => {
  await withTestDb(async (db) => {
    const agent = await registerAgent(db, { name: 'raka' })
    const working = await setAgentStatus(db, 'raka', 'working')
    expect(working.status).toBe('working')
    expect(Date.parse(working.lastSeenAt!)).toBeGreaterThanOrEqual(Date.parse(agent.lastSeenAt!))
    const idle = await setAgentStatus(db, 'raka', 'idle')
    expect(idle.currentTaskId).toBeNull()
    const offline = await setAgentStatus(db, 'raka', 'offline')
    expect(offline.online).toBe(false)
    await expect(setAgentStatus(db, 'nobody', 'idle')).rejects.toThrow('Unknown agent: nobody')
    expect((await getAgentByName(db, 'raka')).name).toBe('raka')
  })
})

test('an orchestrator sorts first', async () => {
  await withTestDb(async (db) => {
    await registerAgent(db, { name: 'worker' })
    await registerAgent(db, { name: 'boss', orchestrator: true })
    expect((await listAgents(db)).map((a) => a.name)).toEqual(['boss', 'worker'])
  })
})

test('update keeps unprovided fields and status validates names and task IDs', async () => {
  await withTestDb(async (db) => {
    const first = await registerAgent(db, { name: 'raka', room: 'bizdev' })
    await setAgentStatus(db, 'raka', 'working')
    const updated = await registerAgent(db, { name: 'raka', role: 'sales' })
    expect([updated.room, updated.seat, updated.status]).toEqual(['bizdev', first.seat, 'working'])
    await expect(registerAgent(db, { name: 'bad name!' })).rejects.toThrow('Invalid agent name: bad name!')
    await expect(setAgentStatus(db, 'raka', 'working', 'nosuchtask')).rejects.toThrow('Unknown task: nosuchtask')
  })
})

test('moving to an empty room takes seat one and stays unique', async () => {
  await withTestDb(async (db) => {
    const raka = await registerAgent(db, { name: 'raka', room: 'bizdev' })
    const sekar = await registerAgent(db, { name: 'sekar', room: 'bizdev' })
    expect([raka.seat, sekar.seat]).toEqual([1, 2])

    const moved = await registerAgent(db, { name: 'raka', room: 'studio' })
    expect(moved.seat).toBe(1)

    const next = await registerAgent(db, { name: 'mira', room: 'studio' })
    expect(next.seat).toBe(2)
  })
})

test('moving into an occupied room takes the lowest free seat', async () => {
  await withTestDb(async (db) => {
    await registerAgent(db, { name: 'raka', room: 'bizdev' })
    await registerAgent(db, { name: 'sekar', room: 'bizdev' })
    await registerAgent(db, { name: 'mira', room: 'studio' })

    const moved = await registerAgent(db, { name: 'raka', room: 'studio' })
    expect(moved.seat).toBe(2)
    const studioSeats = (await listAgents(db))
      .filter((agent) => agent.room === 'studio')
      .map((agent) => agent.seat)
      .sort((a, b) => a - b)
    expect(studioSeats).toEqual([1, 2])
  })
})

test('agent color must be a hex value and invalid stored colors are sanitized', async () => {
  await withTestDb(async (db) => {
    await expect(registerAgent(db, { name: 'raka', color: 'red;position:fixed' })).rejects.toThrow(
      'Invalid agent color',
    )
    const valid = await registerAgent(db, { name: 'raka', color: '#ABCDEF' })
    expect(valid.color).toBe('#ABCDEF')
    await db.execute({
      sql: "UPDATE agents SET color = 'red;position:fixed' WHERE id = ?",
      args: [valid.id],
    })
    const safe = (await listAgents(db)).find((agent) => agent.id === valid.id)!
    expect(safe.color).toBe('#3a86ff')
  })
})

test('registerAgent accepts new division slug riset and rejects invalid room slugs', async () => {
  await withTestDb(async (db) => {
    const riset = await registerAgent(db, { name: 'nala', room: 'riset' })
    expect(riset.room).toBe('riset')
    expect(riset.seat).toBe(1)
    await expect(registerAgent(db, { name: 'bima', room: 'bad room!' })).rejects.toThrow(
      'Invalid room: bad room!',
    )
  })
})
