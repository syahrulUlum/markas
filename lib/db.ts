import { createClient, type Client } from '@libsql/client'

export type Db = Client

export function createDb(
  url = process.env.TURSO_DATABASE_URL,
  authToken = process.env.TURSO_AUTH_TOKEN,
): Db {
  if (!url) throw new Error('TURSO_DATABASE_URL is required')
  return createClient(authToken ? { url, authToken } : { url })
}

export function createPrivateDb(): Db {
  const privateUrl = process.env.MARKAS_PRIVATE_DATABASE_URL || undefined
  const url = privateUrl ?? process.env.TURSO_DATABASE_URL
  const authToken =
    privateUrl === undefined
      ? process.env.TURSO_AUTH_TOKEN || undefined
      : process.env.MARKAS_PRIVATE_AUTH_TOKEN || undefined
  if (!url) throw new Error('MARKAS_PRIVATE_DATABASE_URL or TURSO_DATABASE_URL is required')
  return createDb(url, authToken)
}

export function hasSeparatePrivateDb(): boolean {
  return Boolean(process.env.MARKAS_PRIVATE_DATABASE_URL)
}

async function applySchema(db: Db, schemaUrl: URL): Promise<void> {
  const schema = await Bun.file(schemaUrl).text()
  const statements = schema.split(';').map((statement) => statement.trim()).filter(Boolean)
  await db.batch(statements, 'write')
}

export async function migrate(db: Db): Promise<void> {
  await applySchema(db, new URL('../db/schema.sql', import.meta.url))
}

export async function migratePrivate(db: Db): Promise<void> {
  await applySchema(db, new URL('../db/private-schema.sql', import.meta.url))
}
