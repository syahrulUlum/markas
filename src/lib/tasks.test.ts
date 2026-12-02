import { expect, test } from 'bun:test'
import { agentName, dependencyNames, openDependencyNames, summary, tasksByStatus } from './tasks.ts'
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

test('tasksByStatus and dependencyNames resolve task titles', () => {
  const tasks = [
    { id: 'abcdef1234', title: 'Riset', status: 'todo', dependsOn: [] },
    { id: 'abcdef5678', title: 'Kirim', status: 'todo', dependsOn: ['abcdef1234'] },
    { id: 'missing9876', title: 'Lapor', status: 'done', dependsOn: ['zzzzzz9999extra'] },
  ] as Task[]
  expect(tasksByStatus(tasks, 'todo')).toHaveLength(2)
  expect(dependencyNames(tasks[1], tasks)).toEqual(['Riset'])
  expect(dependencyNames(tasks[2], tasks)).toEqual(['zzzzzz9999'])
})

test('openDependencyNames hides completed dependencies', () => {
  const tasks = [
    { id: 'done000001', title: 'Riset', status: 'done', dependsOn: [] },
    { id: 'open000001', title: 'Kirim', status: 'doing', dependsOn: [] },
    {
      id: 'task000001',
      title: 'Lapor',
      status: 'todo',
      dependsOn: ['done000001', 'open000001', 'missing999extra'],
    },
  ] as Task[]
  expect(openDependencyNames(tasks[2], tasks)).toEqual(['Kirim', 'missing999'])
  expect(dependencyNames(tasks[2], tasks)).toEqual(['Riset', 'Kirim', 'missing999'])
})
