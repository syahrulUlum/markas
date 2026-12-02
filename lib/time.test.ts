import { expect, test } from 'bun:test'
import { formatJakarta, isStale, jakartaDayKey, parseJakarta } from './time.ts'

test('parseJakarta converts WIB to UTC', () => {
  expect(parseJakarta('2026-12-03 09:00')).toBe('2026-12-03T02:00:00.000Z')
  expect(parseJakarta('2026-12-03')).toBe('2026-12-02T17:00:00.000Z')
})

test('formatJakarta renders WIB deterministically', () => {
  expect(formatJakarta('2026-12-03T02:00:00.000Z')).toBe('3 Des 2026 09:00')
  expect(formatJakarta('2026-12-02T17:30:00.000Z')).toBe('3 Des 2026 00:30')
})

test('jakartaDayKey uses the Jakarta date', () => {
  expect(jakartaDayKey('2026-12-02T17:30:00.000Z')).toBe('2026-12-03')
})

test('isStale flips after ten minutes and treats null as stale', () => {
  const now = new Date('2026-12-03T02:00:00.000Z')
  expect(isStale('2026-12-03T01:51:00.000Z', now)).toBe(false)
  expect(isStale('2026-12-03T01:49:00.000Z', now)).toBe(true)
  expect(isStale(null, now)).toBe(true)
})
