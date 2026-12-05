import { expect, test } from 'bun:test'
import {
  computeAgentActivity,
  computeOrchestratorActivity,
  generateCourtyardProps,
  mulberry32,
} from './activity.ts'
import {
  CHAIR_Z,
  DESK_DEPTH,
  DESK_WIDTH,
  ORCHESTRATOR_DESK,
  ORCHESTRATOR_HOME,
  ROOMS,
  SEATS_PER_ROOM,
  seatPosition,
} from './layout.ts'
import type { AgentStatus } from '../../lib/types.ts'

test('mulberry32 produces deterministic sequence in [0, 1)', () => {
  const a = mulberry32(42)
  const b = mulberry32(42)
  const seqA = Array.from({ length: 8 }, () => a())
  const seqB = Array.from({ length: 8 }, () => b())
  expect(seqA).toEqual(seqB)
  expect(seqA.every((n) => n >= 0 && n < 1)).toBe(true)
})

test('generateCourtyardProps stays outside building footprint and entrance pavers', () => {
  const totalWidth = 32
  const propsA = generateCourtyardProps(totalWidth, 42)
  const propsB = generateCourtyardProps(totalWidth, 42)
  expect(propsA).toEqual(propsB)
  expect(propsA.filter((p) => p.kind === 'tree').length).toBeGreaterThanOrEqual(8)
  expect(propsA.some((p) => p.kind === 'shrub')).toBe(true)
  expect(propsA.some((p) => p.kind === 'rock')).toBe(true)

  const halfBuildingX = totalWidth / 2 + 1.35
  for (const prop of propsA) {
    const insideBuilding = Math.abs(prop.x) < halfBuildingX && prop.z > -4.9 && prop.z < 4.75
    const onEntrance = Math.abs(prop.x) < 3.1 && prop.z >= 4.4
    expect(insideBuilding).toBe(false)
    expect(onEntrance).toBe(false)
    if (prop.kind === 'tree' && prop.z > -4.9 && prop.z < 4.75) {
      expect(Math.abs(prop.x)).toBeGreaterThan(totalWidth / 2 + 2.1)
    }
  }
})

test('computeAgentActivity stays seated and still when reducedMotion or offline', () => {
  const stillPose = computeAgentActivity({
    status: 'idle',
    room: 'bizdev',
    chairX: -14.15,
    chairZ: -1.01,
    isOrchestrator: false,
    phase: 0.4,
    time: 6.5,
    still: true,
  })
  expect(stillPose).toMatchObject({
    x: -14.15,
    z: -1.01,
    facingY: 0,
    walking: false,
  })

  const offlinePose = computeAgentActivity({
    status: 'offline',
    room: 'studio',
    chairX: 1.85,
    chairZ: -1.01,
    isOrchestrator: false,
    phase: 1.2,
    time: 8.0,
    still: false,
  })
  expect(offlinePose).toMatchObject({
    x: 1.85,
    z: -1.01,
    facingY: 0,
    walking: false,
    prop: 'none',
  })
})

test('computeAgentActivity keeps idle and blocked movement inside room bounds', () => {
  const studio = ROOMS.find((r) => r.id === 'studio')!
  const seat = seatPosition(studio.id, 1)
  for (const status of ['idle', 'blocked', 'working'] as const) {
    for (let t = 0; t <= 20; t += 0.5) {
      const pose = computeAgentActivity({
        status,
        room: studio.id,
        chairX: seat.x,
        chairZ: seat.z + CHAIR_Z,
        isOrchestrator: false,
        phase: 0.7,
        time: t,
        still: false,
      })
      expect(Math.abs(pose.x - studio.x)).toBeLessThanOrEqual(3.75)
      expect(pose.z).toBeGreaterThanOrEqual(-4.0)
      expect(pose.z).toBeLessThanOrEqual(3.9)
    }
  }
})

test('reviewing agents cross to the Mission Board room to work with other divisions', () => {
  const board = ROOMS.find((room) => room.id === 'keuangan')!
  const studio = ROOMS.find((room) => room.id === 'studio')!
  const seat = seatPosition(studio.id, 1)
  let visited = false
  for (let t = 0; t <= 60; t += 0.25) {
    const pose = computeAgentActivity({
      status: 'reviewing',
      room: studio.id,
      chairX: seat.x,
      chairZ: seat.z + CHAIR_Z,
      isOrchestrator: false,
      phase: 1.1,
      time: t,
      still: false,
    })
    if (Math.abs(pose.x - board.x) <= 2.4 && pose.z < -2.4) visited = true
  }
  expect(visited).toBe(true)
})

test('the orchestrator tours every division and returns to the neutral HQ', () => {
  const visited = new Set<string>()
  let returnedHome = false
  for (let t = 0; t <= 320; t += 0.25) {
    const pose = computeOrchestratorActivity({
      status: 'reviewing',
      phase: 1.1,
      time: t,
      still: false,
    })
    if (Math.abs(pose.x - ORCHESTRATOR_HOME.x) < 0.05 && Math.abs(pose.z - ORCHESTRATOR_HOME.z) < 0.05) {
      returnedHome = true
    }
    for (const room of ROOMS) {
      if (Math.abs(pose.x - room.x) < 0.05 && Math.abs(pose.z - 2.55) < 0.05) visited.add(room.id)
    }
  }
  expect(visited.size).toBe(ROOMS.length)
  expect(returnedHome).toBe(true)
})

test('the orchestrator faces the office like the other agents', () => {
  const pose = computeOrchestratorActivity({ status: 'reviewing', phase: 0.4, time: 0, still: true })
  expect(pose.facingY).toBe(0)
})

test('the orchestrator route never crosses his own command desk', () => {
  for (let t = 0; t <= 320; t += 0.25) {
    const pose = computeOrchestratorActivity({
      status: 'reviewing',
      phase: 1.1,
      time: t,
      still: false,
    })
    if (!pose.walking) continue
    const insideDesk =
      Math.abs(pose.x - ORCHESTRATOR_DESK.x) < ORCHESTRATOR_DESK.halfWidth + 0.1 &&
      Math.abs(pose.z - ORCHESTRATOR_DESK.z) < ORCHESTRATOR_DESK.halfDepth + 0.1
    expect(insideDesk).toBe(false)
  }
})

test('the orchestrator tour never crosses a desk footprint', () => {
  for (let t = 0; t <= 320; t += 0.25) {
    const pose = computeOrchestratorActivity({
      status: 'reviewing',
      phase: 1.1,
      time: t,
      still: false,
    })
    if (!pose.walking) continue
    for (const room of ROOMS) {
      for (let seat = 1; seat <= SEATS_PER_ROOM; seat++) {
        const desk = seatPosition(room.id, seat)
        const insideDesk =
          Math.abs(pose.x - desk.x) < DESK_WIDTH / 2 + 0.22 &&
          Math.abs(pose.z - desk.z) < DESK_DEPTH / 2 + 0.22
        expect(insideDesk).toBe(false)
      }
    }
  }
})

test('the orchestrator stays at the HQ while reduced-motion or offline', () => {
  for (const status of ['offline', 'idle'] as const) {
    const pose = computeOrchestratorActivity({
      status,
      phase: 0.7,
      time: 12,
      still: status === 'idle',
    })
    expect(pose).toMatchObject({
      x: ORCHESTRATOR_HOME.x,
      z: ORCHESTRATOR_HOME.z,
      walking: false,
      seated: false,
    })
  }
})

test('walking routes never cross a desk footprint', () => {
  const statuses: AgentStatus[] = ['idle', 'reviewing', 'blocked']
  for (const room of ROOMS) {
    for (let seat = 1; seat <= SEATS_PER_ROOM; seat++) {
      const position = seatPosition(room.id, seat)
      const chair = { x: position.x, z: position.z + CHAIR_Z }
      for (const status of statuses) {
        for (let t = 0; t <= 45; t += 0.25) {
          const pose = computeAgentActivity({
            status,
            room: room.id,
            chairX: chair.x,
            chairZ: chair.z,
            isOrchestrator: false,
            phase: 1.1,
            time: t,
            still: false,
          })
          if (!pose.walking) continue
          for (const otherRoom of ROOMS) {
            for (let other = 1; other <= SEATS_PER_ROOM; other++) {
              const desk = seatPosition(otherRoom.id, other)
              const insideDesk =
                Math.abs(pose.x - desk.x) < DESK_WIDTH / 2 + 0.22 &&
                Math.abs(pose.z - desk.z) < DESK_DEPTH / 2 + 0.22
              expect(insideDesk).toBe(false)
            }
          }
        }
      }
    }
  }
})
