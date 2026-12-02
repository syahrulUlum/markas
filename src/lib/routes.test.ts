import { expect, test } from 'bun:test'
import { hashFor, pageFromHash } from './routes.ts'

test('routes map known hashes and fall back to kantor', () => {
  expect(pageFromHash('#/tugas')).toBe('tugas')
  expect(pageFromHash('#/kalender')).toBe('kalender')
  expect(pageFromHash('')).toBe('kantor')
  expect(pageFromHash('#/nope')).toBe('kantor')
  expect(hashFor('agen')).toBe('#/agen')
})
