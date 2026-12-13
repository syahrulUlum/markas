import { createDb, migrate, type Db } from '../lib/db.ts'
import { listAgents, registerAgent, setAgentStatus } from '../lib/agents.ts'
import {
  addDependency,
  addTask,
  assignTask,
  claimTask,
  listTasks,
  setTaskStatus,
} from '../lib/tasks.ts'
import { addCalendarEvent, listCalendarEvents } from '../lib/calendar.ts'
import { addNote } from '../lib/events.ts'
import { exportAll, importAll, type Backup } from '../lib/backup.ts'
import type { AgentStatus, Room, TaskStatus } from '../lib/types.ts'
import { ROOM_IDS } from '../lib/rooms.ts'
import { assertFlags, intFlag, parseArgs, stringFlag, type Flags } from './parse.ts'
import { humanTime } from './format.ts'

const ROOM_LIST = ROOM_IDS.join('|')
const TASK_STATUSES: TaskStatus[] = ['todo', 'doing', 'review', 'done', 'blocked']

const COMMAND_FLAGS: Record<string, string[]> = {
  init: [],
  export: [],
  import: [],
  'agent register': ['name', 'role', 'harness', 'room', 'color', 'orchestrator', 'seat'],
  'agent status': ['task'],
  'agent list': [],
  'task add': ['desc', 'assignee', 'priority', 'due', 'created-by'],
  'task assign': ['by'],
  'task claim': ['agent'],
  'task status': [],
  'task dep': [],
  'task list': ['agent', 'status'],
  'cal add': ['start', 'end', 'agent', 'task', 'kind', 'notes'],
  'cal list': ['from', 'to'],
  note: ['agent', 'task'],
}

function commandKey(words: string[]): string {
  return ['agent', 'task', 'cal'].includes(words[0]) ? `${words[0]} ${words[1] ?? ''}` : words[0]
}

const USAGE = `Markas CLI

  markas init
  markas export
  markas import <file>
  markas agent register --name <name> [--role <role>] [--harness <harness>]
                       [--room ${ROOM_LIST}] [--color #rrggbb]
                       [--orchestrator] [--seat <n>]
  markas agent status <name> <working|reviewing|idle|blocked|offline> [--task <id>]
  markas agent list [--json]
  markas task add <title> [--desc <text>] [--assignee <name>] [--priority <n>]
                       [--due "YYYY-MM-DD HH:mm"] [--created-by <name>]
  markas task assign <id> <agent> [--by <agent>]
  markas task claim <id> --agent <name>
  markas task status <id> <todo|doing|review|done|blocked>
  markas task dep <id> <id>
  markas task list [--agent <name>] [--status <status>] [--json]
  markas cal add <title> --start "YYYY-MM-DD HH:mm" [--end "YYYY-MM-DD HH:mm"]
                  [--agent <name>] [--task <id>] [--kind <kind>] [--notes <text>]
  markas cal list [--from YYYY-MM-DD] [--to YYYY-MM-DD] [--json]
  markas note "<message>" [--agent <name>] [--task <id>]
  markas --help`

function need(value: string | undefined, usage: string): string {
  if (value === undefined || value === '') throw new Error(usage)
  return value
}

function printList<T>(
  items: T[],
  flags: Flags,
  columns: string[],
  toRow: (item: T) => Record<string, string | number | boolean | null>,
): void {
  if (flags.json === true) {
    console.log(JSON.stringify(items, null, 2))
    return
  }
  if (items.length === 0) {
    console.log('Tidak ada data.')
    return
  }
  console.log(Bun.inspect.table(items.map(toRow), columns))
}

async function importFile(db: Db, path: string): Promise<void> {
  let backup: unknown
  try {
    backup = JSON.parse(await Bun.file(path).text())
  } catch {
    throw new Error(`Tidak bisa membaca backup: ${path}`)
  }
  if (typeof backup !== 'object' || backup === null) throw new Error(`Backup tidak valid: ${path}`)
  await importAll(db, backup as Backup)
}

async function agentCommand(db: Db, sub: string | undefined, rest: string[], flags: Flags): Promise<void> {
  if (sub === 'register') {
    const usage = `Pemakaian: markas agent register --name <name> [--role <role>] [--harness <harness>] [--room ${ROOM_LIST}] [--color #rrggbb] [--orchestrator] [--seat <n>]`
    const name = need(stringFlag(flags, 'name'), usage)
    const room = stringFlag(flags, 'room')
    if (room !== undefined && !ROOM_IDS.includes(room)) throw new Error(`Room tidak dikenal: ${room}`)
    const agent = await registerAgent(db, {
      name,
      role: stringFlag(flags, 'role'),
      harness: stringFlag(flags, 'harness'),
      room: room as Room | undefined,
      color: stringFlag(flags, 'color'),
      orchestrator: flags.orchestrator === true ? true : undefined,
      seat: intFlag(flags, 'seat'),
    })
    console.log(`Agent terdaftar: ${agent.name} (${agent.id})`)
    return
  }

  if (sub === 'status') {
    const usage =
      'Pemakaian: markas agent status <name> <working|reviewing|idle|blocked|offline> [--task <id>]'
    const name = need(rest[0], usage)
    const status = need(rest[1], usage) as AgentStatus
    const agent = await setAgentStatus(db, name, status, stringFlag(flags, 'task'))
    console.log(`Status ${agent.name}: ${agent.status}`)
    return
  }

  if (sub === 'list') {
    const agents = await listAgents(db)
    printList(
      agents,
      flags,
      ['name', 'role', 'room', 'status', 'seat', 'orchestrator', 'online'],
      (agent) => ({
        name: agent.name,
        role: agent.role,
        room: agent.room,
        status: agent.status,
        seat: agent.seat,
        orchestrator: agent.isOrchestrator,
        online: agent.online,
      }),
    )
    return
  }

  throw new Error('Pemakaian: markas agent register|status|list')
}

async function taskCommand(db: Db, sub: string | undefined, rest: string[], flags: Flags): Promise<void> {
  if (sub === 'add') {
    const usage =
      'Pemakaian: markas task add <title> [--desc <text>] [--assignee <name>] [--priority <n>] [--due "YYYY-MM-DD HH:mm"] [--created-by <name>]'
    const title = need(rest[0], usage)
    const task = await addTask(db, {
      title,
      description: stringFlag(flags, 'desc'),
      assignee: stringFlag(flags, 'assignee'),
      priority: intFlag(flags, 'priority'),
      dueAt: stringFlag(flags, 'due'),
      createdBy: stringFlag(flags, 'created-by'),
    })
    console.log(`Tugas dibuat: ${task.id} ${task.title}`)
    return
  }

  if (sub === 'assign') {
    const usage = 'Pemakaian: markas task assign <id> <agent> [--by <agent>]'
    const taskRef = need(rest[0], usage)
    const agentName = need(rest[1], usage)
    const task = await assignTask(db, taskRef, agentName, stringFlag(flags, 'by'))
    console.log(`Tugas ${task.id} ditugaskan ke ${agentName}.`)
    return
  }

  if (sub === 'claim') {
    const usage = 'Pemakaian: markas task claim <id> --agent <name>'
    const taskRef = need(rest[0], usage)
    const agentName = need(stringFlag(flags, 'agent'), usage)
    const { task, warnings } = await claimTask(db, taskRef, agentName)
    console.log(`Tugas diklaim: ${task.id} oleh ${agentName}`)
    for (const warning of warnings) console.log(`Peringatan: ${warning}`)
    return
  }

  if (sub === 'status') {
    const usage = 'Pemakaian: markas task status <id> <todo|doing|review|done|blocked>'
    const taskRef = need(rest[0], usage)
    const status = need(rest[1], usage) as TaskStatus
    const task = await setTaskStatus(db, taskRef, status)
    console.log(`Status ${task.id}: ${task.status}`)
    return
  }

  if (sub === 'dep') {
    const usage = 'Pemakaian: markas task dep <id> <id>'
    const taskRef = need(rest[0], usage)
    const dependsOnRef = need(rest[1], usage)
    await addDependency(db, taskRef, dependsOnRef)
    console.log(`Dependensi ditambahkan: ${taskRef} -> ${dependsOnRef}`)
    return
  }

  if (sub === 'list') {
    const statusFlag = stringFlag(flags, 'status')
    if (statusFlag !== undefined && !TASK_STATUSES.includes(statusFlag as TaskStatus)) {
      throw new Error(`Status tugas tidak dikenal: ${statusFlag}`)
    }
    const tasks = await listTasks(db, {
      agent: stringFlag(flags, 'agent'),
      status: statusFlag as TaskStatus | undefined,
    })
    printList(
      tasks,
      flags,
      ['id', 'status', 'priority', 'title', 'assignee', 'dueAt'],
      (task) => ({
        id: task.id,
        status: task.status,
        priority: task.priority,
        title: task.title,
        assignee: task.assignee,
        dueAt: humanTime(task.dueAt),
      }),
    )
    return
  }

  throw new Error('Pemakaian: markas task add|assign|claim|status|dep|list')
}

async function calCommand(db: Db, sub: string | undefined, rest: string[], flags: Flags): Promise<void> {
  if (sub === 'add') {
    const usage =
      'Pemakaian: markas cal add <title> --start "YYYY-MM-DD HH:mm" [--end "YYYY-MM-DD HH:mm"] [--agent <name>] [--task <id>] [--kind <kind>] [--notes <text>]'
    const title = need(rest[0], usage)
    const startAt = need(stringFlag(flags, 'start'), usage)
    const event = await addCalendarEvent(db, {
      title,
      startAt,
      endAt: stringFlag(flags, 'end'),
      agent: stringFlag(flags, 'agent'),
      task: stringFlag(flags, 'task'),
      kind: stringFlag(flags, 'kind'),
      notes: stringFlag(flags, 'notes'),
    })
    console.log(`Agenda dibuat: ${event.id} ${event.title}`)
    return
  }

  if (sub === 'list') {
    const events = await listCalendarEvents(db, {
      from: stringFlag(flags, 'from'),
      to: stringFlag(flags, 'to'),
    })
    printList(
      events,
      flags,
      ['id', 'startAt', 'endAt', 'title', 'kind', 'agentId', 'taskId'],
      (event) => ({
        id: event.id,
        startAt: humanTime(event.startAt),
        endAt: humanTime(event.endAt),
        title: event.title,
        kind: event.kind,
        agentId: event.agentId,
        taskId: event.taskId,
      }),
    )
    return
  }

  throw new Error('Pemakaian: markas cal add|list')
}

async function dispatch(db: Db, words: string[], flags: Flags): Promise<void> {
  switch (words[0]) {
    case 'init':
      console.log('Database siap.')
      return

    case 'export':
      console.log(JSON.stringify(await exportAll(db), null, 2))
      return

    case 'import': {
      const path = need(words[1], 'Pemakaian: markas import <file>')
      await importFile(db, path)
      console.log('Backup diimpor.')
      return
    }

    case 'agent':
      await agentCommand(db, words[1], words.slice(2), flags)
      return

    case 'task':
      await taskCommand(db, words[1], words.slice(2), flags)
      return

    case 'cal':
      await calCommand(db, words[1], words.slice(2), flags)
      return

    case 'note': {
      const usage = 'Pemakaian: markas note "<message>" [--agent <name>] [--task <id>]'
      const message = need(words[1], usage)
      const event = await addNote(db, message, {
        agent: stringFlag(flags, 'agent'),
        task: stringFlag(flags, 'task'),
      })
      console.log(`Catatan disimpan: ${event.id}`)
      return
    }

    default:
      throw new Error(USAGE)
  }
}

export async function main(argv: string[] = process.argv.slice(2)): Promise<number> {
  const { words, flags } = parseArgs(argv)

  if (flags.help === true || words[0] === 'help') {
    console.log(USAGE)
    return 0
  }
  if (words.length === 0) {
    console.error(USAGE)
    return 1
  }

  let db: Db | undefined
  try {
    const allowedFlags = COMMAND_FLAGS[commandKey(words)]
    if (allowedFlags) assertFlags(flags, allowedFlags)
    db = createDb()
    await migrate(db)
    await dispatch(db, words, flags)
    return 0
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error))
    return 1
  } finally {
    db?.close()
  }
}

if (import.meta.main) {
  process.exitCode = await main()
}
