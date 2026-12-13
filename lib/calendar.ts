import type { Row } from '@libsql/client'
import { getAgentByName, touchAgent } from './agents.ts'
import type { Db } from './db.ts'
import { newId } from './ids.ts'
import { resolveTask } from './tasks.ts'
import { parseJakarta } from './time.ts'
import type { CalendarEvent } from './types.ts'

const DAY_MS = 86_400_000

export interface AddCalendarEventInput {
  title: string
  startAt: string
  endAt?: string
  agent?: string
  task?: string
  kind?: string
  notes?: string
}

export interface CalendarRange {
  from?: string
  to?: string
}

function toCalendarEvent(row: Row): CalendarEvent {
  return {
    id: String(row.id),
    title: String(row.title),
    startAt: String(row.start_at),
    endAt: row.end_at == null ? null : String(row.end_at),
    agentId: row.agent_id == null ? null : String(row.agent_id),
    taskId: row.task_id == null ? null : String(row.task_id),
    kind: String(row.kind),
    notes: String(row.notes),
  }
}

// Jakarta is a fixed +07:00, so one day later is the next local midnight.
function startOfNextJakartaDay(date: string): string {
  return new Date(Date.parse(parseJakarta(date)) + DAY_MS).toISOString()
}

export async function addCalendarEvent(db: Db, input: AddCalendarEventInput): Promise<CalendarEvent> {
  const title = input.title.trim()
  if (title.length === 0) throw new Error('Invalid calendar title')

  const startAt = parseJakarta(input.startAt)
  const endAt = input.endAt === undefined ? null : parseJakarta(input.endAt)
  if (endAt !== null && endAt <= startAt) throw new Error('endAt must be after startAt')

  const agent = input.agent === undefined ? undefined : await getAgentByName(db, input.agent)
  const task = input.task === undefined ? undefined : await resolveTask(db, input.task)

  const event: CalendarEvent = {
    id: newId(),
    title,
    startAt,
    endAt,
    agentId: agent?.id ?? null,
    taskId: task?.id ?? null,
    kind: input.kind?.trim() || 'event',
    notes: input.notes ?? '',
  }
  await db.execute({
    sql: `INSERT INTO calendar_events (id, title, start_at, end_at, agent_id, task_id, kind, notes)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    args: [
      event.id,
      event.title,
      event.startAt,
      event.endAt,
      event.agentId,
      event.taskId,
      event.kind,
      event.notes,
    ],
  })
  if (agent) await touchAgent(db, agent.name)
  return event
}

export async function listCalendarEvents(db: Db, range: CalendarRange = {}): Promise<CalendarEvent[]> {
  const now = Date.now()
  const lower = range.from === undefined ? new Date(now - 7 * DAY_MS).toISOString() : parseJakarta(range.from)
  const upper = range.to === undefined ? new Date(now + 30 * DAY_MS).toISOString() : startOfNextJakartaDay(range.to)

  const result = await db.execute({
    sql: 'SELECT * FROM calendar_events WHERE start_at >= ? AND start_at < ? ORDER BY start_at ASC',
    args: [lower, upper],
  })
  return result.rows.map(toCalendarEvent)
}
