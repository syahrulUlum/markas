import { expect, test } from 'bun:test'
import { createDb, migrate, migratePrivate } from './db.ts'
import { withTestDb, withTestPrivateDb } from './test-db.ts'

test('createDb requires TURSO_DATABASE_URL', () => {
  const saved = process.env.TURSO_DATABASE_URL
  delete process.env.TURSO_DATABASE_URL
  try {
    expect(() => createDb()).toThrow('TURSO_DATABASE_URL is required')
  } finally {
    if (saved === undefined) delete process.env.TURSO_DATABASE_URL
    else process.env.TURSO_DATABASE_URL = saved
  }
})

test('migrate creates every table and is idempotent', async () => {
  await withTestDb(async (db) => {
    await migrate(db)
    await migrate(db)
    const result = await db.execute("SELECT name FROM sqlite_master WHERE type = 'table'")
    const names = result.rows.map((row) => String(row.name))
    expect(names).toEqual(expect.arrayContaining([
      'agents', 'tasks', 'task_dependencies', 'calendar_events', 'events',
    ]))
  })
})

test('migratePrivate creates every private table and is idempotent', async () => {
  await withTestPrivateDb(async (db) => {
    await migratePrivate(db)
    const result = await db.execute("SELECT name FROM sqlite_master WHERE type = 'table'")
    const names = result.rows.map((row) => String(row.name))
    expect(names).toEqual(expect.arrayContaining([
      'agent_settings',
      'agent_secrets',
      'agent_tokens',
      'requests',
      'agent_messages',
      'telegram_outbox',
      'app_config',
    ]))
  })
})
