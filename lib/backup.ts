import { isValidAgentColor } from './agents.ts'
import type { Db } from './db.ts'

export type RawRowValue = string | number | bigint | ArrayBuffer | null
export type RawRow = Record<string, RawRowValue>

export interface Backup {
  version: 1
  exportedAt: string
  agents: RawRow[]
  tasks: RawRow[]
  task_dependencies: RawRow[]
  calendar_events: RawRow[]
  events: RawRow[]
}

type BackupTable = Exclude<keyof Backup, 'version' | 'exportedAt'>

interface TableSpec {
  table: BackupTable
  columns: string[]
  primaryKey: string[]
}

// Order is the FK-safe insert order for imports.
const TABLES: TableSpec[] = [
  {
    table: 'agents',
    primaryKey: ['id'],
    columns: [
      'id',
      'name',
      'role',
      'harness',
      'room',
      'seat',
      'color',
      'status',
      'current_task_id',
      'is_orchestrator',
      'last_seen_at',
      'created_at',
    ],
  },
  {
    table: 'tasks',
    primaryKey: ['id'],
    columns: [
      'id',
      'title',
      'description',
      'status',
      'assignee',
      'priority',
      'due_at',
      'created_by',
      'created_at',
      'updated_at',
    ],
  },
  {
    table: 'task_dependencies',
    primaryKey: ['task_id', 'depends_on'],
    columns: ['task_id', 'depends_on'],
  },
  {
    table: 'calendar_events',
    primaryKey: ['id'],
    columns: ['id', 'title', 'start_at', 'end_at', 'agent_id', 'task_id', 'kind', 'notes'],
  },
  {
    table: 'events',
    primaryKey: ['id'],
    columns: ['id', 'agent_id', 'task_id', 'type', 'message', 'created_at'],
  },
]

const DATE_COLUMNS: Record<BackupTable, string[]> = {
  agents: ['last_seen_at', 'created_at'],
  tasks: ['due_at', 'created_at', 'updated_at'],
  task_dependencies: [],
  calendar_events: ['start_at', 'end_at'],
  events: ['created_at'],
}

function assertValidBackup(backup: Backup): void {
  for (const { table } of TABLES) {
    if (!Array.isArray(backup[table])) throw new Error(`Backup ${table} must be an array`)
    for (const [index, row] of backup[table].entries()) {
      if (table === 'agents' && !isValidAgentColor(String(row.color))) {
        throw new Error(`Invalid agent color in agents[${index}].color`)
      }
      for (const column of DATE_COLUMNS[table]) {
        const value = row[column]
        if (value === null || value === undefined) continue
        if (typeof value !== 'string' || Number.isNaN(Date.parse(value))) {
          throw new Error(`Backup ${table}[${index}].${column} is not a valid date`)
        }
      }
    }
  }
}

export async function exportAll(db: Db): Promise<Backup> {
  // One read transaction keeps the five tables a consistent snapshot.
  const results = await db.batch(
    TABLES.map(({ table, columns }) => `SELECT ${columns.join(', ')} FROM ${table}`),
    'read',
  )
  const backup: Backup = {
    version: 1,
    exportedAt: new Date().toISOString(),
    agents: [],
    tasks: [],
    task_dependencies: [],
    calendar_events: [],
    events: [],
  }

  for (const [index, { table }] of TABLES.entries()) {
    const result = results[index]
    backup[table] = result.rows.map((row) =>
      Object.fromEntries(result.columns.map((column) => [column, row[column]])),
    )
  }
  return backup
}

async function assertNoAgentNameConflicts(db: Db, agents: RawRow[]): Promise<void> {
  const result = await db.execute('SELECT id, name FROM agents')
  const idsByName = new Map(result.rows.map((row) => [String(row.name), String(row.id)]))
  for (const agent of agents) {
    const name = String(agent.name)
    const existingId = idsByName.get(name)
    if (existingId !== undefined && existingId !== String(agent.id)) {
      throw new Error(`Agent name conflict: ${name}`)
    }
  }
}

export async function importAll(db: Db, backup: Backup): Promise<void> {
  if (backup.version !== 1) throw new Error('Unsupported backup version')
  assertValidBackup(backup)
  // Upsert by id only; a name clash on a different id would otherwise fail mid-batch.
  await assertNoAgentNameConflicts(db, backup.agents)

  const statements = TABLES.flatMap(({ table, columns, primaryKey }) => {
    const updates = columns.filter((column) => !primaryKey.includes(column))
    const conflict =
      updates.length === 0
        ? 'DO NOTHING'
        : `DO UPDATE SET ${updates.map((column) => `${column} = excluded.${column}`).join(', ')}`
    const sql = `INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})
                 ON CONFLICT(${primaryKey.join(', ')}) ${conflict}`
    return backup[table].map((row) => ({ sql, args: columns.map((column) => row[column] ?? null) }))
  })
  if (statements.length > 0) await db.batch(statements, 'write')
}
