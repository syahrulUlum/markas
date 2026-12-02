import { expect, test } from 'bun:test'
import { relativeTime, statusLabel } from './format.ts'

test('relativeTime handles minutes through days', () => {
  const now = new Date('2026-12-03T02:00:00.000Z')
  expect(relativeTime('2026-12-03T01:59:30.000Z', now)).toBe('baru saja')
  expect(relativeTime('2026-12-03T01:55:00.000Z', now)).toBe('5 menit lalu')
  expect(relativeTime('2026-12-02T23:00:00.000Z', now)).toBe('3 jam lalu')
  expect(relativeTime('2026-11-30T02:00:00.000Z', now)).toBe('3 hari lalu')
})

test('status labels are Indonesian', () => {
  expect(statusLabel('working')).toBe('Bekerja')
  expect(statusLabel('blocked')).toBe('Terhambat')
})

test('relativeTime treats future and invalid timestamps as just now', () => {
  const now = new Date('2026-12-03T02:00:00.000Z')
  expect(relativeTime('2026-12-03T09:00:00.000Z', now)).toBe('baru saja')
  expect(relativeTime('bukan tanggal', now)).toBe('baru saja')
})
