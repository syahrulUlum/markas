import { expect, test } from 'bun:test'
import { pollIntervalMs } from './poll.ts'

test('mobile polls less often', () => {
  expect(pollIntervalMs(false)).toBe(5000)
  expect(pollIntervalMs(true)).toBe(10000)
})
