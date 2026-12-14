import { expect, test } from 'bun:test'
import { createDb, migrate } from './db.ts'
import { withTestDb } from './test-db.ts'

test('createDb requires TURSO_DATABASE_URL in production', () => {
  const savedUrl = process.env.TURSO_DATABASE_URL
  const savedEnv = process.env.NODE_ENV
  delete process.env.TURSO_DATABASE_URL
  process.env.NODE_ENV = 'production'
  try {
    expect(() => createDb()).toThrow('TURSO_DATABASE_URL is required in production')
  } finally {
    if (savedUrl === undefined) delete process.env.TURSO_DATABASE_URL
    else process.env.TURSO_DATABASE_URL = savedUrl
    if (savedEnv === undefined) delete process.env.NODE_ENV
    else process.env.NODE_ENV = savedEnv
  }
})

test('migrate creates every board and private table and is idempotent', async () => {
  await withTestDb(async (db) => {
    await migrate(db)
    await migrate(db)
    const result = await db.execute("SELECT name FROM sqlite_master WHERE type = 'table'")
    const names = result.rows.map((row) => String(row.name))
    expect(names).toEqual(expect.arrayContaining([
      'agents', 'tasks', 'task_dependencies', 'calendar_events', 'events',
      'agent_settings', 'agent_secrets', 'agent_tokens', 'requests', 'agent_messages',
      'telegram_outbox', 'app_config',
    ]))
  })
})
