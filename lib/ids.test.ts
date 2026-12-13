import { expect, test } from 'bun:test'
import { newId } from './ids.ts'

test('newId is ten lowercase hex characters', () => {
  expect(newId()).toMatch(/^[0-9a-f]{10}$/)
})
