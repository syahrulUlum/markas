import { expect, test } from 'bun:test'
import type { Snapshot } from '../../lib/types.ts'
import {
  boardRoomId,
  deskViews,
  orchestratorView,
  ROOMS,
  ROOM_DEPTH,
  roomAgents,
  roomDividerPositions,
  SEATS_PER_ROOM,
  seatPosition,
  totalOfficeWidth,
} from './layout.ts'

test('seats are unique per room and inside room bounds', () => {
  for (const room of ROOMS) {
    const seen = new Set<string>()
    for (let seat = 1; seat <= SEATS_PER_ROOM; seat++) {
      const position = seatPosition(room.id, seat)
      const key = `${position.x},${position.z}`
      expect(seen.has(key)).toBe(false)
      seen.add(key)
      expect(Math.abs(position.x - room.x)).toBeLessThanOrEqual(room.width / 2)
      expect(Math.abs(position.z)).toBeLessThanOrEqual(ROOM_DEPTH / 2)
    }
  }
})

test('office width, dividers, and board room derive from ROOMS', () => {
  expect(totalOfficeWidth()).toBe(32)
  expect(roomDividerPositions()).toEqual([-8, 0, 8])
  expect(boardRoomId()).toBe('keuangan')
})

test('roomAgents filters by room', () => {
  const agents = [{ id: '1', room: 'bizdev' }, { id: '2', room: 'riset' }] as never[]
  expect(roomAgents(agents, 'riset').map((a) => a.id)).toEqual(['2'])
})

test('deskViews uses task titles, truncates long ones, and never includes the orchestrator', () => {
  const snapshot = {
    agents: [
      {
        id: 'a1',
        name: 'raka',
        room: 'bizdev',
        seat: 1,
        color: '#fff',
        status: 'working',
        currentTaskId: 't1',
        isOrchestrator: false,
        online: true,
      },
      {
        id: 'a2',
        name: 'bos',
        room: 'markas',
        seat: 1,
        color: '#f2b134',
        status: 'reviewing',
        currentTaskId: null,
        isOrchestrator: true,
        online: true,
      },
    ],
    tasks: [{ id: 't1', title: 'Cari tender yang sangat panjang sekali dan melebihi empat puluh karakter' }],
  } as unknown as Snapshot
  const view = deskViews(snapshot, 'bizdev')[0]
  expect(view.taskTitle.length).toBeLessThanOrEqual(40)
  expect(view.name).toBe('raka')
  expect(view.isOrchestrator).toBe(false)
  expect(deskViews(snapshot, 'bizdev').some((entry) => entry.isOrchestrator)).toBe(false)
})

test('orchestratorView places the boss in the neutral Markas HQ', () => {
  const snapshot = {
    agents: [
      {
        id: 'boss',
        name: 'bos',
        room: 'markas',
        seat: 1,
        color: '#f2b134',
        status: 'reviewing',
        currentTaskId: 't1',
        isOrchestrator: true,
        online: true,
      },
    ],
    tasks: [{ id: 't1', title: 'Sinkronisasi target mingguan lintas divisi' }],
  } as unknown as Snapshot
  const view = orchestratorView(snapshot)
  expect(view).toMatchObject({
    name: 'bos',
    room: 'markas',
    seat: 1,
    isOrchestrator: true,
    status: 'reviewing',
  })
  expect(view?.taskTitle).toContain('Sinkronisasi')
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

test('deskViews gives agents that share a stored seat their own desk', () => {
  const snapshot = {
    agents: [
      { id: 'a1', name: 'raka', room: 'bizdev', seat: 2, color: '#fff', status: 'working', currentTaskId: null, online: true },
      { id: 'a2', name: 'nadia', room: 'bizdev', seat: 2, color: '#fff', status: 'idle', currentTaskId: null, online: true },
      { id: 'a3', name: 'gilang', room: 'bizdev', seat: 9, color: '#fff', status: 'idle', currentTaskId: null, online: true },
    ],
    tasks: [],
  } as unknown as Snapshot
  const seats = deskViews(snapshot, 'bizdev').map((view) => view.seat)
  expect(new Set(seats).size).toBe(3)
  expect(seats).toEqual([2, 3, 8])
})
