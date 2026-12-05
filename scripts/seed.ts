import { listAgents, registerAgent, setAgentStatus, type RegisterAgentInput } from '../lib/agents.ts'
import { addCalendarEvent } from '../lib/calendar.ts'
import { createDb, migrate, type Db } from '../lib/db.ts'
import { addNote } from '../lib/events.ts'
import { addDependency, addTask, listTasks, setTaskStatus } from '../lib/tasks.ts'
import { jakartaDayKey } from '../lib/time.ts'
import type { AgentStatus, TaskStatus } from '../lib/types.ts'

interface SeedAgent extends RegisterAgentInput {
  status: AgentStatus
  taskTitle?: string
}

interface SeedTask {
  key: string
  title: string
  description: string
  assignee: string
  createdBy: string
  priority: number
  status: TaskStatus
  dueOffsetDays?: number
  dependsOn?: string[]
}

const SEED_AGENTS: SeedAgent[] = [
  {
    name: 'bos',
    role: 'Orkestrator',
    harness: 'claude-code',
    room: 'markas',
    seat: 1,
    color: '#f2b134',
    orchestrator: true,
    status: 'reviewing',
    taskTitle: 'Sinkronisasi target mingguan lintas divisi',
  },
  {
    name: 'raka',
    role: 'Pemburu Peluang',
    harness: 'codex',
    room: 'bizdev',
    seat: 1,
    color: '#e4572e',
    status: 'working',
    taskTitle: 'Susun proposal kemitraan Q2',
  },
  {
    name: 'nadia',
    role: 'Kemitraan',
    harness: 'claude-code',
    room: 'bizdev',
    seat: 2,
    color: '#ff6b6b',
    status: 'idle',
  },
  {
    name: 'bima',
    role: 'Analis Anggaran',
    harness: 'gemini',
    room: 'keuangan',
    seat: 2,
    color: '#f77f00',
    status: 'blocked',
    taskTitle: 'Verifikasi invoice vendor cloud',
  },
  {
    name: 'sari',
    role: 'Desainer Sistem',
    harness: 'claude-code',
    room: 'studio',
    seat: 1,
    color: '#2a9d8f',
    status: 'working',
    taskTitle: 'Rancang aset ikon dan badge Markas',
  },
  {
    name: 'dito',
    role: 'Frontend Builder',
    harness: 'opencode',
    room: 'studio',
    seat: 2,
    color: '#3a86ff',
    status: 'reviewing',
    taskTitle: 'Audit kontras tampilan mobile',
  },
  {
    name: 'tari',
    role: 'Peneliti Pasar',
    harness: 'claude-code',
    room: 'riset',
    seat: 1,
    color: '#3a86ff',
    status: 'working',
    taskTitle: 'Benchmark adopsi agen AI lokal',
  },
  {
    name: 'galih',
    role: 'Analis Data',
    harness: 'codex',
    room: 'riset',
    seat: 2,
    color: '#6c5ce7',
    status: 'idle',
  },
]

const SEED_TASKS: SeedTask[] = [
  {
    key: 'benchmark',
    title: 'Benchmark adopsi agen AI lokal',
    description: 'Kumpulkan metrik penggunaan dari 12 tim produk.',
    assignee: 'tari',
    createdBy: 'bos',
    priority: 3,
    status: 'doing',
    dueOffsetDays: 1,
  },
  {
    key: 'proposal',
    title: 'Susun proposal kemitraan Q2',
    description: 'Draft penawaran paket kolaborasi untuk tiga mitra utama.',
    assignee: 'raka',
    createdBy: 'bos',
    priority: 2,
    status: 'doing',
    dueOffsetDays: 2,
    dependsOn: ['benchmark'],
  },
  {
    key: 'invoice',
    title: 'Verifikasi invoice vendor cloud',
    description: 'Menunggu konfirmasi nomor PO dari tim pengadaan.',
    assignee: 'bima',
    createdBy: 'bos',
    priority: 3,
    status: 'blocked',
    dueOffsetDays: 0,
  },
  {
    key: 'assets',
    title: 'Rancang aset ikon dan badge Markas',
    description: 'Finalisasi ikon kubus isometrik dan state warna agen.',
    assignee: 'sari',
    createdBy: 'bos',
    priority: 2,
    status: 'doing',
    dueOffsetDays: 1,
  },
  {
    key: 'audit',
    title: 'Audit kontras tampilan mobile',
    description: 'Pastikan seluruh panel tetap nyaman dibaca pada lebar 375px.',
    assignee: 'dito',
    createdBy: 'sari',
    priority: 1,
    status: 'review',
    dueOffsetDays: 2,
    dependsOn: ['assets'],
  },
  {
    key: 'sync',
    title: 'Sinkronisasi target mingguan lintas divisi',
    description: 'Review progres Bizdev, Keuangan, Studio, dan Riset.',
    assignee: 'bos',
    createdBy: 'bos',
    priority: 3,
    status: 'review',
    dueOffsetDays: 1,
  },
  {
    key: 'archive',
    title: 'Rapikan dokumentasi CLI Markas',
    description: 'Panduan singkat perintah registrasi divisi baru.',
    assignee: 'galih',
    createdBy: 'bos',
    priority: 0,
    status: 'done',
  },
]

const SEED_NOTES = [
  { agent: 'bos', message: 'Divisi Riset resmi aktif; seluruh hasil benchmark masuk ke proposal Q2.' },
  { agent: 'bima', message: 'Butuh konfirmasi nomor PO vendor sebelum invoice bisa dibayar.' },
  { agent: 'sari', message: 'Identitas visual Markas memakai palet indigo #211f33 dan aksen #e4572e.' },
]

function dayOffset(days: number): string {
  return jakartaDayKey(new Date(Date.now() + days * 86_400_000).toISOString())
}

export async function seedDemo(db: Db): Promise<{
  agentsAdded: number
  tasksAdded: number
  eventsAdded: number
  notesAdded: number
}> {
  await migrate(db)

  const existingAgents = new Set((await listAgents(db)).map((agent) => agent.name))
  let agentsAdded = 0
  for (const agent of SEED_AGENTS) {
    await registerAgent(db, agent)
    if (!existingAgents.has(agent.name)) agentsAdded++
  }

  const existingTasks = await listTasks(db)
  const taskByTitle = new Map(existingTasks.map((task) => [task.title, task]))
  const taskByKey = new Map<string, string>()

  for (const existing of existingTasks) {
    const match = SEED_TASKS.find((seed) => seed.title === existing.title)
    if (match) taskByKey.set(match.key, existing.id)
  }

  let tasksAdded = 0
  for (const spec of SEED_TASKS) {
    if (taskByTitle.has(spec.title)) continue
    const created = await addTask(db, {
      title: spec.title,
      description: spec.description,
      assignee: spec.assignee,
      createdBy: spec.createdBy,
      priority: spec.priority,
      dueAt: spec.dueOffsetDays === undefined ? undefined : `${dayOffset(spec.dueOffsetDays)} 17:00`,
    })
    if (spec.status !== 'todo') {
      await setTaskStatus(db, created.id, spec.status)
    }
    taskByKey.set(spec.key, created.id)
    taskByTitle.set(spec.title, created)
    tasksAdded++
  }

  for (const spec of SEED_TASKS) {
    if (!spec.dependsOn?.length) continue
    const taskId = taskByKey.get(spec.key)
    if (!taskId) continue
    for (const depKey of spec.dependsOn) {
      const depId = taskByKey.get(depKey)
      if (depId) await addDependency(db, taskId, depId)
    }
  }

  for (const agent of SEED_AGENTS) {
    const taskId = agent.taskTitle ? taskByTitle.get(agent.taskTitle)?.id : undefined
    await setAgentStatus(db, agent.name, agent.status, taskId)
  }

  const existingCalRows = await db.execute('SELECT title FROM calendar_events')
  const existingCalTitles = new Set(existingCalRows.rows.map((row) => String(row.title)))
  const seedEvents = [
    {
      title: 'Standup Lintas Divisi Markas',
      startAt: `${dayOffset(0)} 09:30`,
      endAt: `${dayOffset(0)} 10:00`,
      agent: 'bos',
      kind: 'sync',
      notes: 'Koordinasi progres Bizdev, Keuangan, Studio, dan Riset.',
    },
    {
      title: 'Review Riset Pasar Q2',
      startAt: `${dayOffset(1)} 14:00`,
      endAt: `${dayOffset(1)} 15:00`,
      agent: 'tari',
      kind: 'review',
      notes: 'Presentasi hasil benchmark ke tim Bizdev.',
    },
    {
      title: 'Batas Verifikasi Vendor Cloud',
      startAt: `${dayOffset(2)} 16:00`,
      agent: 'bima',
      kind: 'deadline',
      notes: 'Pastikan PO disetujui sebelum tutup buku.',
    },
  ]

  let eventsAdded = 0
  for (const event of seedEvents) {
    if (existingCalTitles.has(event.title)) continue
    await addCalendarEvent(db, event)
    eventsAdded++
  }

  const existingNoteRows = await db.execute("SELECT message FROM events WHERE type = 'note'")
  const existingNotes = new Set(existingNoteRows.rows.map((row) => String(row.message)))
  let notesAdded = 0
  for (const note of SEED_NOTES) {
    if (existingNotes.has(note.message)) continue
    await addNote(db, note.message, { agent: note.agent })
    notesAdded++
  }

  return { agentsAdded, tasksAdded, eventsAdded, notesAdded }
}

if (import.meta.main) {
  const db = createDb()
  try {
    const summary = await seedDemo(db)
    console.log(
      `Seed Markas selesai: +${summary.agentsAdded} agen, +${summary.tasksAdded} tugas, +${summary.eventsAdded} jadwal, +${summary.notesAdded} catatan.`,
    )
  } finally {
    db.close()
  }
}
