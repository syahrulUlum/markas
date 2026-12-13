import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createDb, migrate, migratePrivate, type Db } from './db.ts'

async function removeDir(dir: string): Promise<void> {
  for (let attempt = 0; ; attempt++) {
    try {
      rmSync(dir, { recursive: true, force: true })
      return
    } catch (error) {
      // Windows keeps the closed libsql file locked until its statements are finalized.
      if (attempt === 169) throw error
      Bun.gc(true)
      await Bun.sleep(25)
    }
  }
}

export async function withTestDb<T>(run: (db: Db) => Promise<T>): Promise<T> {
  const dir = mkdtempSync(join(tmpdir(), 'markas-test-'))
  const db = createDb(`file:${join(dir, 'test.db').replaceAll('\\', '/')}`)
  try {
    await migrate(db)
    return await run(db)
  } finally {
    db.close()
    Bun.gc(true) // finalize statements left open by a failed write (Windows lock)
    await removeDir(dir)
  }
}

export async function withTestPrivateDb<T>(run: (db: Db) => Promise<T>): Promise<T> {
  const dir = mkdtempSync(join(tmpdir(), 'markas-private-'))
  const db = createDb(`file:${join(dir, 'private.db').replaceAll('\\', '/')}`)
  try {
    await migratePrivate(db)
    return await run(db)
  } finally {
    db.close()
    Bun.gc(true)
    await removeDir(dir)
  }
}
