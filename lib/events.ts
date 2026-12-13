import type { Row } from '@libsql/client'
import { getAgentByName, touchAgent } from './agents.ts'
import type { Db } from './db.ts'
import type { ActivityEvent } from './types.ts'

export interface RecordEventInput {
  type: string
  message: string
  agentId?: string
  taskId?: string
}

export interface NoteOptions {
  agent?: string
  task?: string
}

function toEvent(row: Row): ActivityEvent {
  return {
    id: Number(row.id),
    agentId: row.agent_id == null ? null : String(row.agent_id),
    taskId: row.task_id == null ? null : String(row.task_id),
    type: String(row.type),
    message: String(row.message),
    createdAt: String(row.created_at),
  }
}

export async function recordEvent(db: Db, input: RecordEventInput): Promise<ActivityEvent> {
  const createdAt = new Date().toISOString()
  const result = await db.execute({
    sql: `INSERT INTO events (agent_id, task_id, type, message, created_at)
          VALUES (?, ?, ?, ?, ?)`,
    args: [input.agentId ?? null, input.taskId ?? null, input.type, input.message, createdAt],
  })
  return {
    id: Number(result.lastInsertRowid),
    agentId: input.agentId ?? null,
    taskId: input.taskId ?? null,
    type: input.type,
    message: input.message,
    createdAt,
  }
}

export async function listEvents(db: Db, limit = 50): Promise<ActivityEvent[]> {
  const result = await db.execute({
    sql: 'SELECT * FROM events ORDER BY created_at DESC, id DESC LIMIT ?',
    args: [limit],
  })
  return result.rows.map(toEvent)
}

// Events must not import tasks.ts (tasks.ts imports this module), so task refs
// resolve here with the same exact-then-prefix rules.
async function resolveTaskId(db: Db, ref: string): Promise<string> {
  const needle = ref.trim().toLowerCase()
  if (needle === '') throw new Error(`Unknown task: ${ref}`)

  const exact = await db.execute({ sql: 'SELECT id FROM tasks WHERE id = ? LIMIT 1', args: [needle] })
  if (exact.rows[0]) return String(exact.rows[0].id)

  const pattern = `${needle.replace(/[\\%_]/g, '\\$&')}%`
  const matches = await db.execute({
    sql: "SELECT id FROM tasks WHERE id LIKE ? ESCAPE '\\' LIMIT 2",
    args: [pattern],
  })
  if (matches.rows.length === 0) throw new Error(`Unknown task: ${ref}`)
  if (matches.rows.length > 1) throw new Error(`Ambiguous task: ${ref}`)
  return String(matches.rows[0].id)
}

export async function addNote(db: Db, message: string, opts: NoteOptions = {}): Promise<ActivityEvent> {
  if (message.trim() === '') throw new Error('Note message is required')
  const agent = opts.agent === undefined ? undefined : await getAgentByName(db, opts.agent)
  const taskId = opts.task === undefined ? undefined : await resolveTaskId(db, opts.task)
  const event = await recordEvent(db, { type: 'note', message, agentId: agent?.id, taskId })
  if (agent) await touchAgent(db, agent.name)
  return event
}
