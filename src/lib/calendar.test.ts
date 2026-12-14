import { expect, test } from 'bun:test'
import { agendaDays, agendaSummary, overdueTasks, weekHeading } from './calendar.ts'
import type { CalendarEvent, Task } from '../../lib/types.ts'

test('agenda merges events and task due dates by Jakarta day', () => {
  const events = [{ id: 'e1', title: 'Rapat', startAt: '2026-12-02T17:30:00.000Z' }] as CalendarEvent[]
  const tasks = [{ id: 't1', title: 'Kirim', dueAt: '2026-12-03T10:00:00.000Z' }] as Task[]
  const days = agendaDays(events, tasks, new Date('2026-12-03T02:00:00.000Z'))
  expect(days[0].day).toBe('2026-12-03')
  expect(days[0].items.map((i) => i.title).sort()).toEqual(['Kirim', 'Rapat'])
})

test('agenda returns seven days, filters the window, and sorts each day', () => {
  const events = [
    { id: 'e2', title: 'Sore', startAt: '2026-12-04T09:00:00.000Z' },
    { id: 'e1', title: 'Pagi', startAt: '2026-12-03T01:00:00.000Z' },
    { id: 'e3', title: 'Luar', startAt: '2026-12-10T02:00:00.000Z' },
  ] as CalendarEvent[]
  const tasks = [
    { id: 't1', title: 'Tenggat', dueAt: '2026-12-03T10:00:00.000Z' },
    { id: 't2', title: 'Tanpa tenggat', dueAt: null },
    { id: 't3', title: 'Batas', dueAt: '2026-12-09T16:59:00.000Z' },
  ] as Task[]

  const days = agendaDays(events, tasks, new Date('2026-12-03T02:00:00.000Z'))

  expect(days).toHaveLength(7)
  expect(days.map((d) => d.day)).toEqual([
    '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06', '2026-12-07', '2026-12-08', '2026-12-09',
  ])
  expect(days[0].items).toEqual([
    { kind: 'event', title: 'Pagi', at: '2026-12-03T01:00:00.000Z', id: 'e1' },
    { kind: 'due', title: 'Tenggat', at: '2026-12-03T10:00:00.000Z', id: 't1' },
  ])
  expect(days[1].items.map((i) => i.title)).toEqual(['Sore'])
  expect(days[2].items).toEqual([])
  expect(days[6].items.map((i) => i.title)).toEqual(['Batas'])
  expect(days.flatMap((d) => d.items).map((i) => i.title)).not.toContain('Luar')
})

test('agenda starts from the Jakarta day of now', () => {
  const days = agendaDays([], [], new Date('2026-12-03T18:00:00.000Z'))
  expect(days[0].day).toBe('2026-12-04')
  expect(days.map((d) => d.items)).toEqual([[], [], [], [], [], [], []])
})

test('agenda ignores due dates of done tasks', () => {
  const tasks = [
    { id: 't1', title: 'Selesai', dueAt: '2026-12-03T10:00:00.000Z', status: 'done' },
    { id: 't2', title: 'Terbuka', dueAt: '2026-12-03T11:00:00.000Z', status: 'todo' },
  ] as Task[]
  const days = agendaDays([], tasks, new Date('2026-12-03T02:00:00.000Z'))
  expect(days[0].items.map((item) => item.title)).toEqual(['Terbuka'])
})

test('week heading follows the seven-day window', () => {
  const days = ['2026-12-13', '2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19']
  expect(weekHeading(days)).toBe('13 Des – 19 Desember 2026')
})

test('agenda summary counts the next seven days and flags past-due tasks', () => {
  const now = new Date('2026-12-03T02:00:00.000Z')
  const events = [
    { id: 'today', title: 'Hari ini', startAt: '2026-12-03T10:00:00.000Z' },
    { id: 'past', title: 'Kemarin', startAt: '2026-12-02T02:00:00.000Z' },
    { id: 'far', title: 'Jauh', startAt: '2026-12-11T02:00:00.000Z' },
  ] as CalendarEvent[]
  const tasks = [
    { id: 't1', title: 'Hari ini', dueAt: '2026-12-03T10:00:00.000Z', status: 'todo' },
    { id: 't2', title: 'Lusa', dueAt: '2026-12-05T10:00:00.000Z', status: 'doing' },
    { id: 't3', title: 'Lewat', dueAt: '2026-12-02T10:00:00.000Z', status: 'blocked' },
    { id: 't4', title: 'Lewat selesai', dueAt: '2026-12-02T10:00:00.000Z', status: 'done' },
    { id: 't5', title: 'Tanpa tenggat', dueAt: null, status: 'todo' },
    { id: 't6', title: 'Lewat pagi ini', dueAt: '2026-12-03T00:30:00.000Z', status: 'doing' },
  ] as Task[]

  expect(agendaSummary(events, tasks, now)).toEqual({ agenda: 1, due: 3, overdue: 1 })
})

test('overdueTasks lists open tasks past their Jakarta day, earliest due first', () => {
  const tasks = [
    { id: 't1', title: 'Lewat sore', dueAt: '2026-12-02T10:00:00.000Z', status: 'blocked' },
    { id: 't2', title: 'Hari ini', dueAt: '2026-12-03T00:30:00.000Z', status: 'doing' },
    { id: 't3', title: 'Selesai', dueAt: '2026-12-01T00:00:00.000Z', status: 'done' },
    { id: 't4', title: 'Tanpa tenggat', dueAt: null, status: 'todo' },
    { id: 't5', title: 'Lewat malam', dueAt: '2026-12-02T16:59:00.000Z', status: 'todo' },
  ] as Task[]
  expect(overdueTasks(tasks, new Date('2026-12-03T02:00:00.000Z')).map((task) => task.id)).toEqual([
    't1',
    't5',
  ])
})
