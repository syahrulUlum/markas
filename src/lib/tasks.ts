import type { Agent, Task, TaskStatus } from '../../lib/types.ts'

export function agentName(agents: Agent[], id: string | null): string {
  if (!id) return 'Tanpa agen'
  return agents.find((agent) => agent.id === id)?.name ?? id
}

export function tasksByStatus(tasks: Task[], status: TaskStatus): Task[] {
  return tasks.filter((task) => task.status === status)
}

export function dependencyNames(task: Task, tasks: Task[]): string[] {
  return task.dependsOn.map((id) => tasks.find((candidate) => candidate.id === id)?.title ?? id.slice(0, 10))
}

export function openDependencyNames(task: Task, tasks: Task[]): string[] {
  return task.dependsOn.flatMap((id) => {
    const dependency = tasks.find((candidate) => candidate.id === id)
    if (dependency?.status === 'done') return []
    return [dependency?.title ?? id.slice(0, 10)]
  })
}

export function summary(agents: Agent[], tasks: Task[]): { active: number; open: number; blocked: number } {
  return {
    active: agents.filter((agent) => agent.online && agent.status === 'working').length,
    open: tasks.filter((task) => task.status !== 'done').length,
    blocked: tasks.filter((task) => task.status === 'blocked').length,
  }
}
