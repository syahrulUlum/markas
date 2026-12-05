import { ROOM_WIDTH, ROOMS, type RoomDefinition } from '../../lib/rooms.ts'
import type { Agent, AgentStatus, Room, Snapshot } from '../../lib/types.ts'

export type RoomConfig = RoomDefinition
export { ROOM_WIDTH, ROOMS }

export interface DeskView {
  id: string
  name: string
  color: string
  status: AgentStatus
  taskTitle: string
  taskBlocked: boolean
  isOrchestrator: boolean
  seat: number
  room: Room
}

export const ROOM_DEPTH = 8
export const CHAIR_Z = 0.92
export const DESK_WIDTH = 1
export const DESK_DEPTH = 0.74
// The stored room id stays "markas" for existing rows; the UI calls it Direksi.
export const ORCHESTRATOR_ROOM = 'markas'
export const ORCHESTRATOR_HOME = { x: 0, z: 3.7 }
export const ORCHESTRATOR_DESK = { x: 0, z: 2.98, halfWidth: 1.45, halfDepth: 0.5 }

// Two clean desk rows keep a central aisle and a front aisle free for walking.
// Seats alternate rows so a handful of agents still use the full room.
export const SEAT_LAYOUT: ReadonlyArray<readonly [number, number]> = [
  [-2.5, -2.35],
  [-2.5, 0.75],
  [-0.85, -2.35],
  [-0.85, 0.75],
  [0.85, -2.35],
  [0.85, 0.75],
  [2.5, -2.35],
  [2.5, 0.75],
]

export const SEATS_PER_ROOM = SEAT_LAYOUT.length

// Narrow aisles between desk columns let agents take short direct routes.
const SEAT_COLUMNS = [...new Set(SEAT_LAYOUT.map(([x]) => x))].sort((a, b) => a - b)
export const WALK_LANES: number[] = [
  -3.55,
  ...SEAT_COLUMNS.slice(1).map((column, index) => (SEAT_COLUMNS[index] + column) / 2),
  3.55,
]

const TITLE_LIMIT = 32

export function totalOfficeWidth(): number {
  return ROOMS.length * ROOM_WIDTH
}

export function roomDividerPositions(): number[] {
  const positions: number[] = []
  for (let index = 0; index < ROOMS.length - 1; index++) {
    positions.push((ROOMS[index].x + ROOMS[index + 1].x) / 2)
  }
  return positions
}

export function boardRoomId(): Room {
  return (ROOMS.find((room) => room.theme === 'board') ?? ROOMS[0]).id
}

// shortcut: seats past 8 wrap onto the first free desk; upgrade if a room can exceed 8 agents.
export function seatPosition(room: Room, seat: number): { x: number; z: number } {
  const config = ROOMS.find((candidate) => candidate.id === room) ?? ROOMS[0]
  const index = (Math.max(1, seat) - 1) % SEATS_PER_ROOM
  const [dx, dz] = SEAT_LAYOUT[index]
  return {
    x: config.x + dx,
    z: dz,
  }
}

// Agents in the database can share a stored seat, so the scene hands out unique desks.
function uniqueSeat(agent: Agent, used: Set<number>): number {
  const preferred = Math.max(1, Math.min(agent.seat, SEATS_PER_ROOM))
  for (let step = 0; step < SEATS_PER_ROOM; step++) {
    const candidate = ((preferred - 1 + step) % SEATS_PER_ROOM) + 1
    if (!used.has(candidate)) {
      used.add(candidate)
      return candidate
    }
  }
  return preferred
}

export function roomAgents(agents: Agent[], room: Room): Agent[] {
  return agents.filter((agent) => agent.room === room)
}

function truncateTitle(title: string): string {
  return title.length > TITLE_LIMIT ? `${title.slice(0, TITLE_LIMIT - 1)}…` : title
}

export function deskViews(snapshot: Snapshot, room: Room): DeskView[] {
  const tasks = new Map(snapshot.tasks.map((task) => [task.id, task]))
  const used = new Set<number>()
  const agents = roomAgents(snapshot.agents, room)
    .filter((agent) => !agent.isOrchestrator)
    .sort((a, b) => a.seat - b.seat || a.name.localeCompare(b.name))
  return agents.map((agent) => {
    const task = agent.currentTaskId ? tasks.get(agent.currentTaskId) : undefined
    return {
      id: agent.id,
      name: agent.name,
      color: agent.color,
      // Scene and fallback share the display status, so stale agents render offline.
      status: agent.online ? agent.status : 'offline',
      taskTitle: truncateTitle(task?.title ?? 'Tanpa tugas'),
      taskBlocked: task?.status === 'blocked',
      isOrchestrator: false,
      seat: uniqueSeat(agent, used),
      room: agent.room,
    }
  })
}

// The orchestrator lives in the neutral HQ, not in any division.
export function orchestratorView(snapshot: Snapshot): DeskView | undefined {
  const agent = snapshot.agents.find((candidate) => candidate.isOrchestrator)
  if (!agent) return undefined
  const task = agent.currentTaskId
    ? snapshot.tasks.find((candidate) => candidate.id === agent.currentTaskId)
    : undefined
  return {
    id: agent.id,
    name: agent.name,
    color: agent.color,
    status: agent.online ? agent.status : 'offline',
    taskTitle: truncateTitle(task?.title ?? 'Tanpa tugas'),
    taskBlocked: task?.status === 'blocked',
    isOrchestrator: true,
    seat: 1,
    room: ORCHESTRATOR_ROOM,
  }
}
