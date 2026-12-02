import { createClient, type Client } from '@libsql/client'

export type Db = Client

export function createDb(
  url = process.env.TURSO_DATABASE_URL,
  authToken = process.env.TURSO_AUTH_TOKEN,
): Db {
  if (!url) throw new Error('TURSO_DATABASE_URL is required')
  return createClient(authToken === undefined ? { url } : { url, authToken })
}

export async function migrate(db: Db): Promise<void> {
  const schema = await Bun.file(new URL('../db/schema.sql', import.meta.url)).text()
  const statements = schema.split(';').map((statement) => statement.trim()).filter(Boolean)
  await db.batch(statements, 'write')
}
