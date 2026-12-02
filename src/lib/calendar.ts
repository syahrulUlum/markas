import type { CalendarEvent, Task } from '../../lib/types.ts'
import { jakartaDayKey } from '../../lib/time.ts'

const DAY_MS = 86_400_000
const HOUR_MS = 3_600_000

export interface AgendaItem {
  kind: 'event' | 'due'
  title: string
  at: string
  id: string
}

export interface AgendaDay {
  day: string
  items: AgendaItem[]
}

function shiftDay(day: string, offset: number): string {
  const [year, month, date] = day.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, date + offset)).toISOString().slice(0, 10)
}

export function startOfWeekJakarta(now: Date): string {
  const jakarta = new Date(now.getTime() + 7 * HOUR_MS)
  const midnight = Date.UTC(jakarta.getUTCFullYear(), jakarta.getUTCMonth(), jakarta.getUTCDate())
  const mondayOffset = (new Date(midnight).getUTCDay() + 6) % 7
  return new Date(midnight - mondayOffset * DAY_MS).toISOString().slice(0, 10)
}

export function weekDays(now: Date): string[] {
  const monday = startOfWeekJakarta(now)
  return Array.from({ length: 7 }, (_, index) => shiftDay(monday, index))
}

export function agendaDays(calendar: CalendarEvent[], tasks: Task[], now: Date): AgendaDay[] {
  const start = jakartaDayKey(now.toISOString())
  const days: AgendaDay[] = Array.from({ length: 7 }, (_, index) => ({
    day: shiftDay(start, index),
    items: [],
  }))
  const byDay = new Map(days.map((entry) => [entry.day, entry]))

  const items: AgendaItem[] = calendar.map((event) => ({
    kind: 'event',
    title: event.title,
    at: event.startAt,
    id: event.id,
  }))
  for (const task of tasks) {
    if (task.dueAt !== null) items.push({ kind: 'due', title: task.title, at: task.dueAt, id: task.id })
  }

  for (const item of items) {
    byDay.get(jakartaDayKey(item.at))?.items.push(item)
  }
  for (const entry of days) {
    entry.items.sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
  }
  return days
}
