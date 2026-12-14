import { expect, test } from 'bun:test'
import { assertFlags, parseArgs, stringFlag } from './parse.ts'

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

test('boolean flags accept true/false and never swallow the next word', () => {
  expect(parseArgs(['agent', 'register', '--name', 'x', '--orchestrator=true']).flags).toEqual({
    name: 'x',
    orchestrator: true,
  })
  expect(parseArgs(['task', 'list', '--json=true']).flags).toEqual({ json: true })
  expect(parseArgs(['task', 'list', '--json=false']).flags).toEqual({})
  const parsed = parseArgs(['agent', 'register', '--name', 'x', '--orchestrator', 'extra'])
  expect(parsed.flags).toEqual({ name: 'x', orchestrator: true })
  expect(parsed.words).toEqual(['agent', 'register', 'extra'])
  expect(() => parseArgs(['task', 'list', '--json=maybe'])).toThrow('--json hanya menerima true atau false')
})

test('unknown flags and value flags without a value are rejected', () => {
  expect(() => assertFlags({ asignee: 'bos' }, ['assignee'])).toThrow('Flag tidak dikenal: --asignee')
  expect(() => assertFlags({ assignee: 'bos', json: true }, ['assignee'])).not.toThrow()
  expect(() => stringFlag({ due: true }, 'due')).toThrow('--due butuh nilai')
})
