import type { Row } from '@libsql/client'
import type { Db } from './db.ts'

export async function resolveTaskRow(db: Db, taskRef: string): Promise<Row> {
  const needle = taskRef.trim().toLowerCase()
  if (needle === '') throw new Error(`Unknown task: ${taskRef}`)

  const exact = await db.execute({ sql: 'SELECT * FROM tasks WHERE id = ? LIMIT 1', args: [needle] })
  if (exact.rows[0]) return exact.rows[0]

  const pattern = `${needle.replace(/[\\%_]/g, '\\$&')}%`
  const matches = await db.execute({
    sql: "SELECT * FROM tasks WHERE id LIKE ? ESCAPE '\\' LIMIT 2",
    args: [pattern],
  })
  if (matches.rows.length === 0) throw new Error(`Unknown task: ${taskRef}`)
  if (matches.rows.length > 1) throw new Error(`Ambiguous task: ${taskRef}`)
  return matches.rows[0]
}
