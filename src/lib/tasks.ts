import type { Agent, Task } from '../../lib/types.ts'

export function agentName(agents: Agent[], id: string | null): string {
  if (!id) return 'Tanpa agen'
  return agents.find((agent) => agent.id === id)?.name ?? id
}

export function summary(agents: Agent[], tasks: Task[]): { active: number; open: number; blocked: number } {
  return {
    active: agents.filter((agent) => agent.online && agent.status === 'working').length,
    open: tasks.filter((task) => task.status !== 'done').length,
    blocked: tasks.filter((task) => task.status === 'blocked').length,
  }
}
