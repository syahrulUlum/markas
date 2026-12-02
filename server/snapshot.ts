import { listAgents } from '../lib/agents.ts'
import { listCalendarEvents } from '../lib/calendar.ts'
import type { Db } from '../lib/db.ts'
import { listEvents } from '../lib/events.ts'
import { listTasks } from '../lib/tasks.ts'
import { jakartaDayKey } from '../lib/time.ts'
import type { Dependency, Snapshot } from '../lib/types.ts'

const DAY_MS = 86_400_000
const DONE_LIMIT = 100
const EVENT_LIMIT = 50

export async function getSnapshot(db: Db, now = new Date()): Promise<Snapshot> {
  const from = new Date(now.getTime() - 7 * DAY_MS)
  const to = new Date(now.getTime() + 30 * DAY_MS)

  const [agents, tasks, calendar, events] = await Promise.all([
    listAgents(db, now),
    listTasks(db),
    listCalendarEvents(db, { from: jakartaDayKey(from.toISOString()), to: jakartaDayKey(to.toISOString()) }),
    listEvents(db, EVENT_LIMIT),
  ])

  const visibleTasks = [
    ...tasks.filter((task) => task.status !== 'done'),
    ...tasks
      .filter((task) => task.status === 'done')
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .slice(0, DONE_LIMIT),
  ]
  const dependencies: Dependency[] = visibleTasks.flatMap((task) =>
    task.dependsOn.map((dependsOn) => ({ taskId: task.id, dependsOn })),
  )

  return { agents, tasks: visibleTasks, dependencies, calendar, events, fetchedAt: now.toISOString() }
}
