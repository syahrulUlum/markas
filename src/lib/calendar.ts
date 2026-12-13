import type { CalendarEvent, Task } from '../../lib/types.ts'
import { jakartaDayKey } from '../../lib/time.ts'

const DAY_MS = 86_400_000
const HOUR_MS = 3_600_000

const monthShort = new Intl.DateTimeFormat('id-ID', { month: 'short', timeZone: 'Asia/Jakarta' })
const monthLong = new Intl.DateTimeFormat('id-ID', {
  month: 'long',
  year: 'numeric',
  timeZone: 'Asia/Jakarta',
})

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

// Day numbers come from the day strings so a viewer outside WIB still sees the same dates as the columns.
export function weekHeading(days: string[]): string {
  if (days.length < 7) return ''
  const first = new Date(`${days[0]}T12:00:00+07:00`)
  const last = new Date(`${days[6]}T12:00:00+07:00`)
  return `${Number(days[0].slice(-2))} ${monthShort.format(first)} – ${Number(days[6].slice(-2))} ${monthLong.format(last)}`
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
    if (task.dueAt !== null && task.status !== 'done') {
      items.push({ kind: 'due', title: task.title, at: task.dueAt, id: task.id })
    }
  }

  for (const item of items) {
    byDay.get(jakartaDayKey(item.at))?.items.push(item)
  }
  for (const entry of days) {
    entry.items.sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
  }
  return days
}

export interface AgendaSummary {
  agenda: number
  due: number
  overdue: number
}

export function agendaSummary(
  calendar: CalendarEvent[],
  tasks: Task[],
  now: Date,
): AgendaSummary {
  const items = agendaDays(calendar, tasks, now).flatMap((day) => day.items)
  const dueItems = items.filter((item) => item.kind === 'due')
  const nowMs = now.getTime()
  return {
    agenda: items.filter((item) => item.kind === 'event').length,
    due: dueItems.filter((item) => Date.parse(item.at) >= nowMs).length,
    overdue: tasks.filter(
      (task) => task.status !== 'done' && task.dueAt !== null && Date.parse(task.dueAt) < nowMs,
    ).length,
  }
}
