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
}

// Order is the FK-safe insert order for imports.
const TABLES: TableSpec[] = [
  {
    table: 'agents',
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
  { table: 'task_dependencies', columns: ['task_id', 'depends_on'] },
  {
    table: 'calendar_events',
    columns: ['id', 'title', 'start_at', 'end_at', 'agent_id', 'task_id', 'kind', 'notes'],
  },
  { table: 'events', columns: ['id', 'agent_id', 'task_id', 'type', 'message', 'created_at'] },
]

export async function exportAll(db: Db): Promise<Backup> {
  const backup: Backup = {
    version: 1,
    exportedAt: new Date().toISOString(),
    agents: [],
    tasks: [],
    task_dependencies: [],
    calendar_events: [],
    events: [],
  }

  for (const { table, columns } of TABLES) {
    const result = await db.execute(`SELECT ${columns.join(', ')} FROM ${table}`)
    backup[table] = result.rows.map((row) =>
      Object.fromEntries(result.columns.map((column) => [column, row[column]])),
    )
  }
  return backup
}

export async function importAll(db: Db, backup: Backup): Promise<void> {
  if (backup.version !== 1) throw new Error('Unsupported backup version')

  const statements = TABLES.flatMap(({ table, columns }) =>
    backup[table].map((row) => ({
      sql: `INSERT OR REPLACE INTO ${table} (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`,
      args: columns.map((column) => row[column] ?? null),
    })),
  )
  if (statements.length > 0) await db.batch(statements, 'write')
}
