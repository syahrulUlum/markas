import { expect, test } from 'bun:test'
import { exportAll, importAll } from './backup.ts'
import { listAgents, registerAgent } from './agents.ts'
import { addTask, addDependency, resolveTask } from './tasks.ts'
import { addCalendarEvent, listCalendarEvents } from './calendar.ts'
import { listEvents, recordEvent } from './events.ts'
import { withTestDb } from './test-db.ts'

test('export and import round-trip into an empty database', async () => {
  await withTestDb(async (source) => {
    await registerAgent(source, { name: 'raka', role: 'tender' })
    const task = await addTask(source, { title: 'Cari tender', assignee: 'raka' })
    const backup = await exportAll(source)

    await withTestDb(async (target) => {
      await importAll(target, backup)
      expect((await listAgents(target)).map((a) => a.name)).toEqual(['raka'])
      expect((await resolveTask(target, task.id)).title).toBe('Cari tender')
    })
  })
})

test('import upserts without deleting unrelated rows', async () => {
  await withTestDb(async (source) => {
    await registerAgent(source, { name: 'raka' })
    const backup = await exportAll(source)
    await withTestDb(async (target) => {
      await registerAgent(target, { name: 'sekar' })
      await importAll(target, backup)
      expect((await listAgents(target)).map((a) => a.name).sort()).toEqual(['raka', 'sekar'])
    })
  })
})

test('unsupported versions are rejected', async () => {
  await withTestDb(async (db) => {
    await expect(importAll(db, { version: 2 } as never)).rejects.toThrow('Unsupported backup version')
  })
})

test('re-import preserves rows that only exist in the target', async () => {
  await withTestDb(async (source) => {
    await registerAgent(source, { name: 'raka' })
    await addTask(source, { title: 'Dari backup' })
    const backup = await exportAll(source)

    await withTestDb(async (target) => {
      await importAll(target, backup)
      const raka = (await listAgents(target)).find((agent) => agent.name === 'raka')!
      const local = await addTask(target, { title: 'Hanya target', assignee: 'raka' })
      await importAll(target, backup)
      expect((await resolveTask(target, local.id)).assignee).toBe(raka.id)
    })
  })
})

test('rejects an agent name conflict before writing anything', async () => {
  await withTestDb(async (source) => {
    await source.execute(
      "INSERT INTO agents (id, name, created_at) VALUES ('src-raka', 'raka', '2026-12-03T00:00:00.000Z')",
    )
    const backup = await exportAll(source)

    await withTestDb(async (target) => {
      await target.execute(
        "INSERT INTO agents (id, name, created_at) VALUES ('tgt-raka', 'raka', '2026-12-03T00:00:00.000Z')",
      )
      await expect(importAll(target, backup)).rejects.toThrow('Agent name conflict: raka')
      expect((await listAgents(target)).map((agent) => agent.id)).toEqual(['tgt-raka'])
    })
  })
})

test('round-trips dependencies, calendar events, and activity events', async () => {
  await withTestDb(async (source) => {
    await registerAgent(source, { name: 'raka', role: 'tender' })
    const first = await addTask(source, { title: 'Riset tender' })
    const second = await addTask(source, { title: 'Kirim dokumen', assignee: 'raka' })
    await addDependency(source, second.id, first.id)
    const meeting = await addCalendarEvent(source, {
      title: 'Kickoff',
      startAt: '2026-12-04',
      agent: 'raka',
      task: second.id,
    })
    const note = await recordEvent(source, { type: 'note', message: 'Catatan', taskId: second.id })
    const backup = await exportAll(source)

    expect(backup.agents).toHaveLength(1)
    expect(backup.tasks).toHaveLength(2)
    expect(backup.task_dependencies).toHaveLength(1)
    expect(backup.calendar_events).toHaveLength(1)
    expect(backup.events.some((event) => event.id === note.id)).toBe(true)

    await withTestDb(async (target) => {
      await importAll(target, backup)
      await importAll(target, backup)

      expect((await resolveTask(target, second.id)).dependsOn).toEqual([first.id])

      const events = await listCalendarEvents(target, { from: '2026-12-01', to: '2026-12-31' })
      expect(events.map((event) => event.id)).toEqual([meeting.id])

      expect((await listEvents(target)).find((event) => event.id === note.id)?.message).toBe('Catatan')
    })
  })
})

test('import rejects an invalid agent color before writing anything', async () => {
  await withTestDb(async (source) => {
    await registerAgent(source, { name: 'raka' })
    const backup = await exportAll(source)
    backup.agents[0].color = 'red;position:fixed;inset:0'
    await withTestDb(async (target) => {
      await expect(importAll(target, backup)).rejects.toThrow('Invalid agent color')
      expect(await listAgents(target)).toHaveLength(0)
    })
  })
})

test('import rejects an invalid date before writing anything', async () => {
  await withTestDb(async (source) => {
    await registerAgent(source, { name: 'raka' })
    await addTask(source, { title: 'Cari tender', dueAt: '2026-12-05 17:00' })
    const backup = await exportAll(source)
    backup.tasks[0].due_at = 'besok'

    await withTestDb(async (target) => {
      await expect(importAll(target, backup)).rejects.toThrow(/valid date/)
      expect(await listAgents(target)).toHaveLength(0)
    })
  })
})
