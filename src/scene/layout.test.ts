import { expect, test } from 'bun:test'
import { ROOMS, roomAgents, seatPosition } from './layout.ts'

test('seats are unique per room and inside room bounds', () => {
  const room = ROOMS[0]
  const seen = new Set<string>()
  for (let seat = 1; seat <= 6; seat++) {
    const position = seatPosition(room.id, seat)
    const key = `${position.x},${position.z}`
    expect(seen.has(key)).toBe(false)
    seen.add(key)
    expect(Math.abs(position.x - room.x)).toBeLessThanOrEqual(room.width / 2)
  }
})

test('roomAgents filters by room', () => {
  const agents = [{ id: '1', room: 'bizdev' }, { id: '2', room: 'studio' }] as never[]
  expect(roomAgents(agents, 'bizdev').map((a) => a.id)).toEqual(['1'])
})
