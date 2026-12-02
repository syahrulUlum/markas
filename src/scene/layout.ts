import type { Agent, AgentStatus, Room, Snapshot } from '../../lib/types.ts'

export interface RoomConfig {
  id: Room
  label: string
  x: number
  width: number
  floor: string
  rug: string
}

export interface DeskView {
  id: string
  name: string
  color: string
  status: AgentStatus
  taskTitle: string
  seat: number
  room: Room
}

export const ROOM_DEPTH = 10

// Rooms sit side by side along x, with a two-unit walkway between them.
export const ROOMS: RoomConfig[] = [
  { id: 'bizdev', label: 'Bizdev', x: -12, width: 10, floor: '#d9b98c', rug: '#e4572e' },
  { id: 'keuangan', label: 'Keuangan', x: 0, width: 10, floor: '#d6b088', rug: '#f2b134' },
  { id: 'studio', label: 'Studio', x: 12, width: 10, floor: '#ddc4a1', rug: '#2a9d8f' },
]

const COLUMN_OFFSETS = [-3.6, -1.2, 1.2, 3.6]
const ROW_OFFSETS = [-3, 0, 3]
export const SEATS_PER_ROOM = COLUMN_OFFSETS.length * ROW_OFFSETS.length
const TITLE_LIMIT = 40

// Seats 1-12 form a 4x3 grid inside the room.
// shortcut: seats past 12 wrap onto desk 1 instead of moving out of the room; upgrade if a room can exceed 12 agents.
export function seatPosition(room: Room, seat: number): { x: number; z: number } {
  const config = ROOMS.find((candidate) => candidate.id === room) ?? ROOMS[0]
  const index = (Math.max(1, seat) - 1) % SEATS_PER_ROOM
  const column = index % COLUMN_OFFSETS.length
  const row = Math.floor(index / COLUMN_OFFSETS.length)
  return {
    x: config.x + COLUMN_OFFSETS[column],
    z: ROW_OFFSETS[row],
  }
}

export function roomAgents(agents: Agent[], room: Room): Agent[] {
  return agents.filter((agent) => agent.room === room)
}

function truncateTitle(title: string): string {
  return title.length > TITLE_LIMIT ? `${title.slice(0, TITLE_LIMIT - 1)}…` : title
}

export function deskViews(snapshot: Snapshot, room: Room): DeskView[] {
  const titles = new Map(snapshot.tasks.map((task) => [task.id, task.title]))
  return roomAgents(snapshot.agents, room).map((agent) => ({
    id: agent.id,
    name: agent.name,
    color: agent.color,
    // Scene and fallback share the display status, so stale agents render offline.
    status: agent.online ? agent.status : 'offline',
    taskTitle: truncateTitle(titles.get(agent.currentTaskId ?? '') ?? 'Tanpa tugas'),
    seat: agent.seat,
    room: agent.room,
  }))
}
