import type { Row } from '@libsql/client'
import { getAgentByName, setAgentStatus, touchAgent } from './agents.ts'
import type { Db } from './db.ts'
import { recordEvent } from './events.ts'
import { newId } from './ids.ts'
import { parseJakarta } from './time.ts'
import type { Task, TaskStatus } from './types.ts'

const STATUSES: TaskStatus[] = ['todo', 'doing', 'review', 'done', 'blocked']

export interface AddTaskInput {
  title: string
  description?: string
  assignee?: string
  priority?: number
  dueAt?: string
  createdBy?: string
}

export interface TaskFilter {
  agent?: string
  status?: TaskStatus
  doneLimit?: number
}

export interface ClaimResult {
  task: Task
  warnings: string[]
}

function toTask(row: Row, dependsOn: string[]): Task {
  return {
    id: String(row.id),
    title: String(row.title),
    description: String(row.description),
    status: String(row.status) as TaskStatus,
    assignee: row.assignee == null ? null : String(row.assignee),
    priority: Number(row.priority),
    dueAt: row.due_at == null ? null : String(row.due_at),
    createdBy: row.created_by == null ? null : String(row.created_by),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
    dependsOn,
  }
}

async function dependsOnFor(db: Db, taskId: string): Promise<string[]> {
  const result = await db.execute({
    sql: 'SELECT depends_on FROM task_dependencies WHERE task_id = ? ORDER BY depends_on',
    args: [taskId],
  })
  return result.rows.map((row) => String(row.depends_on))
}

async function resolveTaskRow(db: Db, taskRef: string): Promise<Row> {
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

export async function resolveTask(db: Db, taskRef: string): Promise<Task> {
  const row = await resolveTaskRow(db, taskRef)
  return toTask(row, await dependsOnFor(db, String(row.id)))
}

export async function addTask(db: Db, input: AddTaskInput): Promise<Task> {
  const title = input.title.trim()
  if (title.length === 0 || title.length > 120) throw new Error('Invalid task title')
  const priority = input.priority ?? 0
  if (!Number.isInteger(priority)) throw new Error('Invalid task priority')
  const dueAt = input.dueAt === undefined ? null : parseJakarta(input.dueAt)
  const assignee = input.assignee === undefined ? undefined : await getAgentByName(db, input.assignee)
  const createdBy = input.createdBy === undefined ? undefined : await getAgentByName(db, input.createdBy)

  const id = newId()
  const now = new Date().toISOString()
  await db.execute({
    sql: `INSERT INTO tasks
            (id, title, description, status, assignee, priority, due_at, created_by, created_at, updated_at)
          VALUES (?, ?, ?, 'todo', ?, ?, ?, ?, ?, ?)`,
    args: [
      id,
      title,
      input.description ?? '',
      assignee?.id ?? null,
      priority,
      dueAt,
      createdBy?.id ?? null,
      now,
      now,
    ],
  })
  if (createdBy) await touchAgent(db, createdBy.name)
  await recordEvent(db, { type: 'create', message: 'Tugas dibuat', taskId: id, agentId: createdBy?.id })
  return resolveTask(db, id)
}

export async function assignTask(
  db: Db,
  taskRef: string,
  agentName: string,
  assignedBy?: string,
): Promise<Task> {
  const task = await resolveTask(db, taskRef)
  const agent = await getAgentByName(db, agentName)
  const actor = assignedBy === undefined ? undefined : await getAgentByName(db, assignedBy)

  await db.execute({
    sql: 'UPDATE tasks SET assignee = ?, updated_at = ? WHERE id = ?',
    args: [agent.id, new Date().toISOString(), task.id],
  })
  if (actor) await touchAgent(db, actor.name)
  await recordEvent(db, {
    type: 'assign',
    message: `Ditugaskan ke ${agent.name}`,
    taskId: task.id,
    agentId: actor?.id,
  })
  return resolveTask(db, task.id)
}

async function agentNameById(db: Db, agentId: string): Promise<string> {
  const holder = await db.execute({ sql: 'SELECT name FROM agents WHERE id = ?', args: [agentId] })
  return holder.rows[0] ? String(holder.rows[0].name) : agentId
}

export async function claimTask(db: Db, taskRef: string, agentName: string): Promise<ClaimResult> {
  const task = await resolveTask(db, taskRef)
  const agent = await getAgentByName(db, agentName)

  if (task.assignee !== null && task.assignee !== agent.id) {
    throw new Error(`Task already held by ${await agentNameById(db, task.assignee)}`)
  }

  const open = await db.execute({
    sql: `SELECT d.depends_on FROM task_dependencies d
          JOIN tasks t ON t.id = d.depends_on
          WHERE d.task_id = ? AND t.status <> 'done'
          ORDER BY d.depends_on`,
    args: [task.id],
  })
  const warnings = open.rows.map((row) => `Menunggu ${String(row.depends_on)}`)

  // Conditional update makes the claim atomic against a concurrent claim from another process.
  const result = await db.execute({
    sql: `UPDATE tasks SET assignee = ?, status = 'doing', updated_at = ?
          WHERE id = ? AND (assignee IS NULL OR assignee = ?)`,
    args: [agent.id, new Date().toISOString(), task.id, agent.id],
  })
  if (result.rowsAffected === 0) {
    const current = await db.execute({ sql: 'SELECT assignee FROM tasks WHERE id = ?', args: [task.id] })
    const holderId = current.rows[0]?.assignee
    const name = holderId == null ? 'another agent' : await agentNameById(db, String(holderId))
    throw new Error(`Task already held by ${name}`)
  }
  await setAgentStatus(db, agent.name, 'working', task.id)
  await recordEvent(db, {
    type: 'claim',
    message: `Diklaim oleh ${agent.name}`,
    taskId: task.id,
    agentId: agent.id,
  })
  return { task: await resolveTask(db, task.id), warnings }
}

export async function setTaskStatus(db: Db, taskRef: string, status: TaskStatus): Promise<Task> {
  if (!STATUSES.includes(status)) throw new Error(`Invalid task status: ${status}`)
  const task = await resolveTask(db, taskRef)
  await db.execute({
    sql: 'UPDATE tasks SET status = ?, updated_at = ? WHERE id = ?',
    args: [status, new Date().toISOString(), task.id],
  })
  await recordEvent(db, { type: 'status', message: `Status → ${status}`, taskId: task.id })
  return resolveTask(db, task.id)
}

export async function addDependency(db: Db, taskRef: string, dependsOnRef: string): Promise<void> {
  const task = await resolveTask(db, taskRef)
  const dependsOn = await resolveTask(db, dependsOnRef)
  if (task.id === dependsOn.id) throw new Error('A task cannot depend on itself')
  const cycle = await db.execute({
    sql: `WITH RECURSIVE chain(id) AS (
            SELECT depends_on FROM task_dependencies WHERE task_id = ?
            UNION
            SELECT d.depends_on FROM task_dependencies d JOIN chain c ON d.task_id = c.id
          )
          SELECT 1 FROM chain WHERE id = ? LIMIT 1`,
    args: [dependsOn.id, task.id],
  })
  if (cycle.rows.length > 0) throw new Error('Dependency cycle')
  await db.execute({
    sql: 'INSERT OR IGNORE INTO task_dependencies (task_id, depends_on) VALUES (?, ?)',
    args: [task.id, dependsOn.id],
  })
}

export async function listTasks(db: Db, filter: TaskFilter = {}): Promise<Task[]> {
  const clauses: string[] = []
  const args: string[] = []
  if (filter.agent !== undefined) {
    const agent = await getAgentByName(db, filter.agent)
    clauses.push('assignee = ?')
    args.push(agent.id)
    await touchAgent(db, agent.name)
  }
  if (filter.status !== undefined) {
    clauses.push('status = ?')
    args.push(filter.status)
  }
  const where = clauses.length === 0 ? '' : ` WHERE ${clauses.join(' AND ')}`

  let rows: Row[]
  if (filter.doneLimit === undefined || filter.status !== undefined) {
    rows = (await db.execute({ sql: `SELECT * FROM tasks${where}`, args })).rows
  } else {
    const openWhere = clauses.length === 0 ? " WHERE status <> 'done'" : ` WHERE ${[...clauses, "status <> 'done'"].join(' AND ')}`
    const doneWhere = clauses.length === 0 ? " WHERE status = 'done'" : ` WHERE ${[...clauses, "status = 'done'"].join(' AND ')}`
    const [openResult, doneResult] = await Promise.all([
      db.execute({ sql: `SELECT * FROM tasks${openWhere}`, args }),
      db.execute({
        sql: `SELECT * FROM tasks${doneWhere} ORDER BY updated_at DESC LIMIT ?`,
        args: [...args, filter.doneLimit],
      }),
    ])
    rows = [...openResult.rows, ...doneResult.rows]
  }

  const depsResult = await db.execute(
    'SELECT task_id, depends_on FROM task_dependencies ORDER BY task_id, depends_on',
  )
  const deps = new Map<string, string[]>()
  for (const row of depsResult.rows) {
    const key = String(row.task_id)
    deps.set(key, [...(deps.get(key) ?? []), String(row.depends_on)])
  }

  const tasks = rows.map((row) => toTask(row, deps.get(String(row.id)) ?? []))
  const open = tasks.filter((task) => task.status !== 'done')
  const done = tasks.filter((task) => task.status === 'done')
  open.sort((a, b) => b.priority - a.priority || a.createdAt.localeCompare(b.createdAt))
  done.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  return [...open, ...done]
}
