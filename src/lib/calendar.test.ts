import { expect, test } from 'bun:test'
import { agendaDays, startOfWeekJakarta, weekDays } from './calendar.ts'
import type { CalendarEvent, Task } from '../../lib/types.ts'

test('week starts on Monday in Jakarta', () => {
  expect(startOfWeekJakarta(new Date('2026-12-03T02:00:00.000Z'))).toBe('2026-11-30')
  expect(weekDays(new Date('2026-12-03T02:00:00.000Z'))).toEqual([
    '2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06',
  ])
})

test('week start respects the Jakarta midnight boundary', () => {
  expect(startOfWeekJakarta(new Date('2026-11-29T16:59:59.000Z'))).toBe('2026-11-23')
  expect(startOfWeekJakarta(new Date('2026-11-29T17:00:00.000Z'))).toBe('2026-11-30')
  expect(weekDays(new Date('2026-12-06T17:30:00.000Z'))[0]).toBe('2026-12-07')
})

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
