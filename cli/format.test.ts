import { expect, test } from 'bun:test'
import { humanTime } from './format.ts'

test('humanTime renders Jakarta wall time and passes null through', () => {
  expect(humanTime('2026-12-05T10:00:00.000Z')).toBe('5 Des 2026 17:00')
  expect(humanTime(null)).toBeNull()
})
