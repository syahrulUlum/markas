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

export const ROOM_DEPTH = 8

// Three rooms share one continuous floor: bizdev | keuangan | studio.
export const ROOMS: RoomConfig[] = [
  { id: 'bizdev', label: 'Bizdev', x: -8, width: 8, floor: '#ead7b7', rug: '#e4572e' },
  { id: 'keuangan', label: 'Keuangan', x: 0, width: 8, floor: '#eddabb', rug: '#f2b134' },
  { id: 'studio', label: 'Studio', x: 8, width: 8, floor: '#e5d3b8', rug: '#2a9d8f' },
]

const COLUMN_OFFSETS = [-2.7, -0.9, 0.9, 2.7]
const ROW_OFFSETS = [-2.2, 0, 2.2]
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
