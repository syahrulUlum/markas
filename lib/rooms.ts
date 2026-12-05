export type RoomTheme = 'lounge' | 'board' | 'espresso' | 'lab'

export interface RoomDefinition {
  id: string
  label: string
  x: number
  width: number
  floor: string
  rug: string
  theme: RoomTheme
}

interface RoomSeed {
  id: string
  label: string
  floor: string
  rug: string
  theme: RoomTheme
}

export const ROOM_WIDTH = 8
const ROOM_SLUG_PATTERN = /^[a-z0-9_-]{1,24}$/

const ROOM_SEEDS: readonly RoomSeed[] = [
  { id: 'bizdev', label: 'Bizdev', floor: '#efe2ce', rug: '#e4572e', theme: 'lounge' },
  { id: 'keuangan', label: 'Keuangan', floor: '#f4ead8', rug: '#f2b134', theme: 'board' },
  { id: 'studio', label: 'Studio', floor: '#ebe0d0', rug: '#2a9d8f', theme: 'espresso' },
  { id: 'riset', label: 'Riset', floor: '#e8edf4', rug: '#3a86ff', theme: 'lab' },
]

export const ROOMS: RoomDefinition[] = ROOM_SEEDS.map((seed, index) => ({
  ...seed,
  x: (index - (ROOM_SEEDS.length - 1) / 2) * ROOM_WIDTH,
  width: ROOM_WIDTH,
}))

export const ROOM_IDS: string[] = ROOMS.map((room) => room.id)

export function isValidRoomSlug(room: string): boolean {
  return ROOM_SLUG_PATTERN.test(room)
}

export function getRoom(id: string): RoomDefinition | undefined {
  return ROOMS.find((room) => room.id === id)
}
