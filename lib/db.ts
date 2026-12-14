import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { createClient, type Client } from '@libsql/client'

export type Db = Client

const LOCAL_URL = 'file:.data/dev.db'
let warnedLocal = false

export function createDb(
  url = process.env.TURSO_DATABASE_URL ||
    (process.env.NODE_ENV === 'production' ? undefined : LOCAL_URL),
  authToken = process.env.TURSO_AUTH_TOKEN,
): Db {
  if (!url) {
    throw new Error(
      'TURSO_DATABASE_URL is required in production (set NODE_ENV=production).',
    )
  }

  if (url.startsWith('file:')) {
    const filePath = url.slice('file:'.length)
    if (filePath !== ':memory:') {
      try {
        mkdirSync(dirname(filePath), { recursive: true })
      } catch {
        // The driver will report a useful error if the path is still invalid.
      }
    }
    if (!process.env.TURSO_DATABASE_URL && !warnedLocal) {
      warnedLocal = true
      console.warn(
        'TURSO_DATABASE_URL is not set: using the local .data/dev.db database for development.',
      )
    }
  }

  return createClient(authToken ? { url, authToken } : { url })
}

async function applySchema(db: Db, schemaUrl: URL): Promise<void> {
  const schema = await Bun.file(schemaUrl).text()
  const statements = schema.split(';').map((statement) => statement.trim()).filter(Boolean)
  await db.batch(statements, 'write')
}

export async function migrate(db: Db): Promise<void> {
  await applySchema(db, new URL('../db/schema.sql', import.meta.url))
  await applySchema(db, new URL('../db/private-schema.sql', import.meta.url))
}
