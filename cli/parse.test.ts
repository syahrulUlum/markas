import { expect, test } from 'bun:test'
import { parseArgs } from './parse.ts'

test('parseArgs splits words, values, equals, and boolean flags', () => {
  expect(parseArgs(['task', 'add', 'Cari tender', '--agent', 'raka', '--json'])).toEqual({
    words: ['task', 'add', 'Cari tender'],
    flags: { agent: 'raka', json: true },
  })
  expect(parseArgs(['--desc=dua kata']).flags).toEqual({ desc: 'dua kata' })
})

test('parseArgs keeps a flag value that starts with a dash', () => {
  expect(parseArgs(['note', '--agent', '-x']).flags).toEqual({ agent: '-x' })
})
