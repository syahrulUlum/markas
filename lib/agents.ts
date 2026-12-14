import type { Row } from '@libsql/client'
import type { Db } from './db.ts'
import { newId } from './ids.ts'
import { isValidRoomSlug } from './rooms.ts'
import { isStale } from './time.ts'
import type { Agent, AgentStatus, Room } from './types.ts'

const STATUSES: AgentStatus[] = ['working', 'reviewing', 'idle', 'blocked', 'offline']
const ACTIVE_STATUSES = new Set<AgentStatus>(['working', 'reviewing', 'blocked'])
const NAME_PATTERN = /^[a-z0-9_-]{1,32}$/
const COLOR_PATTERN = /^#[0-9a-f]{6}$/i
const DEFAULT_COLOR = '#3a86ff'

export function isValidAgentColor(color: string): boolean {
  return COLOR_PATTERN.test(color)
}

function validateColor(color: string): string {
  const trimmed = color.trim()
  if (!isValidAgentColor(trimmed)) throw new Error(`Invalid agent color: ${color}`)
  return trimmed
}

export interface RegisterAgentInput {
  name: string
  role?: string
  harness?: string
  room?: Room
  color?: string
  orchestrator?: boolean
  seat?: number
}

function normalizeName(name: string): string {
  const normalized = name.trim().toLowerCase()
  if (!NAME_PATTERN.test(normalized)) throw new Error(`Invalid agent name: ${name}`)
  return normalized
}

function validateRoom(room: string): Room {
  if (!isValidRoomSlug(room)) throw new Error(`Invalid room: ${room}`)
  return room
}

function toAgent(row: Row, now: Date): Agent {
  const lastSeenAt = row.last_seen_at == null ? null : String(row.last_seen_at)
  return {
    id: String(row.id),
    name: String(row.name),
    role: String(row.role),
    harness: String(row.harness),
    room: String(row.room) as Room,
    seat: Number(row.seat),
    color: isValidAgentColor(String(row.color)) ? String(row.color) : DEFAULT_COLOR,
    status: String(row.status) as AgentStatus,
    currentTaskId: row.current_task_id == null ? null : String(row.current_task_id),
    isOrchestrator: Number(row.is_orchestrator) === 1,
    lastSeenAt,
    createdAt: String(row.created_at),
    online: String(row.status) !== 'offline' && !isStale(lastSeenAt, now),
  }
}

async function findAgentRow(db: Db, name: string): Promise<Row | undefined> {
  const result = await db.execute({ sql: 'SELECT * FROM agents WHERE name = ?', args: [name] })
  return result.rows[0]
}

async function nextSeat(db: Db, room: Room): Promise<number> {
  const result = await db.execute({ sql: 'SELECT seat FROM agents WHERE room = ?', args: [room] })
  const used = new Set(result.rows.map((row) => Number(row.seat)))
  let seat = 1
  while (used.has(seat)) seat++
  return seat
}

export async function registerAgent(db: Db, input: RegisterAgentInput): Promise<Agent> {
  const name = normalizeName(input.name)
  const now = new Date()
  const nowIso = now.toISOString()
  const existing = await findAgentRow(db, name)

  if (existing) {
    const currentRoom = String(existing.room) as Room
    const room = input.room === undefined ? currentRoom : validateRoom(input.room)
    // A moved agent must not carry a colliding seat into the new room.
    const seat = input.seat ?? (room === currentRoom ? Number(existing.seat) : await nextSeat(db, room))
    await db.execute({
      sql: `UPDATE agents SET role = ?, harness = ?, room = ?, seat = ?, color = ?,
              is_orchestrator = ?, last_seen_at = ? WHERE id = ?`,
      args: [
        input.role ?? String(existing.role),
        input.harness ?? String(existing.harness),
        room,
        seat,
        input.color === undefined
          ? isValidAgentColor(String(existing.color))
            ? String(existing.color)
            : DEFAULT_COLOR
          : validateColor(input.color),
        input.orchestrator === undefined ? Number(existing.is_orchestrator) : input.orchestrator ? 1 : 0,
        nowIso,
        String(existing.id),
      ],
    })
    return toAgent((await findAgentRow(db, name))!, now)
  }

  const room = input.room === undefined ? 'studio' : validateRoom(input.room)
  await db.execute({
    sql: `INSERT INTO agents
            (id, name, role, harness, room, seat, color, status, current_task_id,
             is_orchestrator, last_seen_at, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, 'idle', NULL, ?, ?, ?)`,
    args: [
      newId(),
      name,
      input.role ?? '',
      input.harness ?? 'unknown',
      room,
      input.seat ?? (await nextSeat(db, room)),
      input.color === undefined ? DEFAULT_COLOR : validateColor(input.color),
      input.orchestrator ? 1 : 0,
      nowIso,
      nowIso,
    ],
  })
  return toAgent((await findAgentRow(db, name))!, now)
}

export async function setAgentStatus(
  db: Db,
  name: string,
  status: AgentStatus,
  taskId?: string,
): Promise<Agent> {
  const normalized = normalizeName(name)
  if (!STATUSES.includes(status)) throw new Error(`Invalid agent status: ${status}`)

  const existing = await findAgentRow(db, normalized)
  if (!existing) throw new Error(`Unknown agent: ${normalized}`)

  if (taskId !== undefined) {
    const task = await db.execute({ sql: 'SELECT id FROM tasks WHERE id = ?', args: [taskId] })
    if (task.rows.length === 0) throw new Error(`Unknown task: ${taskId}`)
  }

  const currentTaskId = ACTIVE_STATUSES.has(status)
    ? taskId ?? (existing.current_task_id == null ? null : String(existing.current_task_id))
    : null
  const now = new Date()
  await db.execute({
    sql: 'UPDATE agents SET status = ?, current_task_id = ?, last_seen_at = ? WHERE id = ?',
    args: [status, currentTaskId, now.toISOString(), String(existing.id)],
  })
  return toAgent((await findAgentRow(db, normalized))!, now)
}

export async function getAgentByName(db: Db, name: string, now = new Date()): Promise<Agent> {
  const normalized = normalizeName(name)
  const row = await findAgentRow(db, normalized)
  if (!row) throw new Error(`Unknown agent: ${normalized}`)
  return toAgent(row, now)
}

export async function getAgentById(db: Db, id: string, now = new Date()): Promise<Agent | undefined> {
  const result = await db.execute({ sql: 'SELECT * FROM agents WHERE id = ?', args: [id] })
  const row = result.rows[0]
  return row ? toAgent(row, now) : undefined
}

export async function listAgents(db: Db, now = new Date()): Promise<Agent[]> {
  const result = await db.execute('SELECT * FROM agents ORDER BY is_orchestrator DESC, name ASC')
  return result.rows.map((row) => toAgent(row, now))
}

export async function touchAgent(db: Db, name: string): Promise<void> {
  const normalized = normalizeName(name)
  const result = await db.execute({
    sql: 'UPDATE agents SET last_seen_at = ? WHERE name = ?',
    args: [new Date().toISOString(), normalized],
  })
  if (result.rowsAffected === 0) throw new Error(`Unknown agent: ${normalized}`)
}
