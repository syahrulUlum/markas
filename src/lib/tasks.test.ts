import { expect, test } from 'bun:test'
import { agentName, summary } from './tasks.ts'
import type { Agent, Task } from '../../lib/types.ts'

const agent = { id: 'a1', name: 'raka', status: 'working', online: true } as Agent

test('agentName resolves and falls back', () => {
  expect(agentName([agent], 'a1')).toBe('raka')
  expect(agentName([agent], null)).toBe('Tanpa agen')
})

test('summary counts active, open, and blocked', () => {
  const agents = [agent, { ...agent, id: 'a2', status: 'offline' }] as Agent[]
  const tasks = [
    { id: 't1', status: 'todo' }, { id: 't2', status: 'done' }, { id: 't3', status: 'blocked' },
  ] as Task[]
  expect(summary(agents, tasks)).toEqual({ active: 1, open: 2, blocked: 1 })
})
