import { expect, test } from 'bun:test'
import type { Snapshot } from '../../lib/types.ts'
import { deskViews, ROOMS, ROOM_DEPTH, roomAgents, seatPosition } from './layout.ts'

test('seats 1-12 are unique per room and inside room bounds', () => {
  for (const room of ROOMS) {
    const seen = new Set<string>()
    for (let seat = 1; seat <= 12; seat++) {
      const position = seatPosition(room.id, seat)
      const key = `${position.x},${position.z}`
      expect(seen.has(key)).toBe(false)
      seen.add(key)
      expect(Math.abs(position.x - room.x)).toBeLessThanOrEqual(room.width / 2)
      expect(Math.abs(position.z)).toBeLessThanOrEqual(ROOM_DEPTH / 2)
    }
  }
})

test('roomAgents filters by room', () => {
  const agents = [{ id: '1', room: 'bizdev' }, { id: '2', room: 'studio' }] as never[]
  expect(roomAgents(agents, 'bizdev').map((a) => a.id)).toEqual(['1'])
})

test('deskViews uses task titles and truncates long ones', () => {
  const snapshot = {
    agents: [{ id: 'a1', name: 'raka', room: 'bizdev', seat: 1, color: '#fff', status: 'working', currentTaskId: 't1' }],
    tasks: [{ id: 't1', title: 'Cari tender yang sangat panjang sekali dan melebihi empat puluh karakter' }],
  } as Snapshot
  const view = deskViews(snapshot, 'bizdev')[0]
  expect(view.taskTitle.length).toBeLessThanOrEqual(40)
  expect(view.name).toBe('raka')
})

test('deskViews filters rooms, defaults missing tasks, and keeps overflow seats', () => {
  const snapshot = {
    agents: [
      {
        id: 'a1',
        name: 'raka',
        room: 'bizdev',
        seat: 7,
        color: '#b07a50',
        status: 'idle',
        currentTaskId: null,
        online: true,
      },
      {
        id: 'a2',
        name: 'sekar',
        room: 'studio',
        seat: 1,
        color: '#2a9d8f',
        status: 'blocked',
        currentTaskId: null,
        online: false,
      },
    ],
    tasks: [],
  } as unknown as Snapshot
  const bizdev = deskViews(snapshot, 'bizdev')
  expect(bizdev).toHaveLength(1)
  expect(bizdev[0]).toMatchObject({ id: 'a1', seat: 7, taskTitle: 'Tanpa tugas', status: 'idle' })
  expect(deskViews(snapshot, 'studio')[0].status).toBe('offline')
})
