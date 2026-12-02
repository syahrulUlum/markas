import type { Agent, Room } from '../../lib/types.ts'

export interface RoomConfig {
  id: Room
  label: string
  x: number
  width: number
  floor: string
  rug: string
}

export const ROOM_DEPTH = 10

// Rooms sit side by side along x, with a one-unit walkway between them.
export const ROOMS: RoomConfig[] = [
  { id: 'bizdev', label: 'Bizdev', x: -12, width: 10, floor: '#d9b98c', rug: '#e4572e' },
  { id: 'keuangan', label: 'Keuangan', x: 0, width: 10, floor: '#d6b088', rug: '#f2b134' },
  { id: 'studio', label: 'Studio', x: 12, width: 10, floor: '#ddc4a1', rug: '#2a9d8f' },
]

const COLUMN_OFFSET = 2.4
const ROW_OFFSET = 3

// Seats 1-6 form a 2x3 grid inside the room; extra seats wrap rather than leave the floor.
export function seatPosition(room: Room, seat: number): { x: number; z: number } {
  const config = ROOMS.find((candidate) => candidate.id === room) ?? ROOMS[0]
  const index = ((Math.max(1, seat) - 1) % 6) as number
  const column = index % 2
  const row = Math.floor(index / 2)
  return {
    x: config.x + (column === 0 ? -COLUMN_OFFSET : COLUMN_OFFSET),
    z: -ROW_OFFSET + row * ROW_OFFSET,
  }
}

export function roomAgents(agents: Agent[], room: Room): Agent[] {
  return agents.filter((agent) => agent.room === room)
}
