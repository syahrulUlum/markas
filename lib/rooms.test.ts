import { expect, test } from 'bun:test'
import { getRoom, isValidRoomSlug, ROOM_IDS, ROOM_WIDTH, ROOMS } from './rooms.ts'

test('ROOMS exposes 4 divisions centered symmetrically at ROOM_WIDTH spacing', () => {
  expect(ROOM_IDS).toEqual(['bizdev', 'keuangan', 'studio', 'riset'])
  expect(ROOMS.map((r) => r.x)).toEqual([-12, -4, 4, 12])
  expect(ROOMS.every((r) => r.width === ROOM_WIDTH)).toBe(true)
  expect(getRoom('riset')?.label).toBe('Riset')
  expect(getRoom('unknown')).toBeUndefined()
})

test('isValidRoomSlug accepts lowercase slugs and rejects malformed names', () => {
  expect(isValidRoomSlug('bizdev')).toBe(true)
  expect(isValidRoomSlug('riset')).toBe(true)
  expect(isValidRoomSlug('tim-ai_2')).toBe(true)
  expect(isValidRoomSlug('')).toBe(false)
  expect(isValidRoomSlug('bad room!')).toBe(false)
  expect(isValidRoomSlug('UPPER')).toBe(false)
})
