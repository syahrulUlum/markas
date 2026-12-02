export type Room = 'bizdev' | 'keuangan' | 'studio'

export type AgentStatus = 'working' | 'reviewing' | 'idle' | 'blocked' | 'offline'

export type TaskStatus = 'todo' | 'doing' | 'review' | 'done' | 'blocked'

export interface Agent {
  id: string
  name: string
  role: string
  harness: string
  room: Room
  seat: number
  color: string
  status: AgentStatus
  currentTaskId: string | null
  isOrchestrator: boolean
  lastSeenAt: string | null
  createdAt: string
  online: boolean
}

export interface Task {
  id: string
  title: string
  description: string
  status: TaskStatus
  assignee: string | null
  priority: number
  dueAt: string | null
  createdBy: string | null
  createdAt: string
  updatedAt: string
  dependsOn: string[]
}

export interface Dependency {
  taskId: string
  dependsOn: string
}

export interface CalendarEvent {
  id: string
  title: string
  startAt: string
  endAt: string | null
  agentId: string | null
  taskId: string | null
  kind: string
  notes: string
}

export interface ActivityEvent {
  id: number
  agentId: string | null
  taskId: string | null
  type: string
  message: string
  createdAt: string
}

export interface Snapshot {
  agents: Agent[]
  tasks: Task[]
  dependencies: Dependency[]
  calendar: CalendarEvent[]
  events: ActivityEvent[]
  fetchedAt: string
}
