import type { Row } from '@libsql/client'
import { getAgentByName, touchAgent } from './agents.ts'
import type { Db } from './db.ts'
import { resolveTaskRow } from './task-ref.ts'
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

export async function addNote(db: Db, message: string, opts: NoteOptions = {}): Promise<ActivityEvent> {
  if (message.trim() === '') throw new Error('Note message is required')
  const agent = opts.agent === undefined ? undefined : await getAgentByName(db, opts.agent)
  const taskId = opts.task === undefined ? undefined : String((await resolveTaskRow(db, opts.task)).id)
  const event = await recordEvent(db, { type: 'note', message, agentId: agent?.id, taskId })
  if (agent) await touchAgent(db, agent.name)
  return event
}
