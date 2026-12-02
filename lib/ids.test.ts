import { expect, test } from 'bun:test'
import { newId, resolveOne } from './ids.ts'

test('newId is ten lowercase hex characters', () => {
  expect(newId()).toMatch(/^[0-9a-f]{10}$/)
})

test('resolveOne accepts exact and unique prefixes', () => {
  const items = [{ id: 'abc1234567' }, { id: 'def1234567' }]
  expect(resolveOne(items, 'abc1234567', 'task').id).toBe('abc1234567')
  expect(resolveOne(items, 'def', 'task').id).toBe('def1234567')
})

test('resolveOne rejects unknown and ambiguous references', () => {
  const items = [{ id: 'abc1234567' }, { id: 'abd1234567' }]
  expect(() => resolveOne(items, 'zzz', 'task')).toThrow('Unknown task: zzz')
  expect(() => resolveOne(items, 'ab', 'task')).toThrow('Ambiguous task: ab')
})
