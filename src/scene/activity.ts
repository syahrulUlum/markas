import type { AgentStatus, Room } from '../../lib/types.ts'
import { boardRoomId, ORCHESTRATOR_HOME, ROOMS, WALK_LANES } from './layout.ts'

export interface CourtyardProp {
  kind: 'tree' | 'shrub' | 'rock' | 'lamp'
  x: number
  z: number
  scale: number
  rotation: number
  tint: string
}

export interface AgentActivityInput {
  status: AgentStatus
  room: Room
  chairX: number
  chairZ: number
  isOrchestrator: boolean
  phase: number
  time: number
  still: boolean
}

export interface OrchestratorActivityInput {
  status: AgentStatus
  phase: number
  time: number
  still: boolean
}

export interface AgentActivityPose {
  x: number
  z: number
  facingY: number
  walking: boolean
  walkCycle: number
  seated: boolean
  prop: 'none' | 'paper' | 'mug'
}

const TREE_TINTS = ['#4c8f4b', '#5aa054', '#5da657', '#67b05c'] as const
const SHRUB_TINTS = ['#569b51', '#67ad5c', '#74b866'] as const
const ROCK_TINTS = ['#9b948c', '#8a847d', '#ada59c'] as const

export function mulberry32(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function generateCourtyardProps(totalWidth: number, seed = 42): CourtyardProp[] {
  const rand = mulberry32(seed)
  const props: CourtyardProp[] = []
  const halfFloor = totalWidth / 2

  const tooClose = (x: number, z: number, minDist: number): boolean =>
    props.some((p) => Math.hypot(p.x - x, p.z - z) < minDist)

  const validExterior = (x: number, z: number): boolean => {
    // Keep a canopy-sized margin outside the walls so leaves never pierce them.
    const insideBuilding = Math.abs(x) < halfFloor + 1.85 && z > -5.35 && z < 5.15
    const onEntrance = Math.abs(x) < 3.1 && z >= 4.4
    return !insideBuilding && !onEntrance
  }

  const placeInBand = (
    kind: CourtyardProp['kind'],
    count: number,
    minDist: number,
    scaleMin: number,
    scaleMax: number,
    tints: readonly string[],
    pickPoint: () => [number, number],
  ): void => {
    let placed = 0
    for (let attempt = 0; attempt < count * 10 && placed < count; attempt++) {
      const [x, z] = pickPoint()
      if (!validExterior(x, z) || tooClose(x, z, minDist)) continue
      props.push({
        kind,
        x: Number(x.toFixed(2)),
        z: Number(z.toFixed(2)),
        scale: Number((scaleMin + rand() * (scaleMax - scaleMin)).toFixed(2)),
        rotation: Number((rand() * Math.PI * 2).toFixed(2)),
        tint: tints[Math.floor(rand() * tints.length)],
      })
      placed++
    }
  }

  // Side trees sit fully outside the wall line, back grove well behind the building.
  placeInBand('tree', 3, 2.2, 0.78, 0.9, TREE_TINTS, () => [
    -(halfFloor + 2.35 + rand() * 0.45),
    -6.1 + rand() * 11.8,
  ])
  placeInBand('tree', 3, 2.2, 0.78, 0.9, TREE_TINTS, () => [
    halfFloor + 2.35 + rand() * 0.45,
    -6.1 + rand() * 11.8,
  ])
  const backTrees = Math.max(4, Math.round(totalWidth / 6))
  placeInBand('tree', backTrees, 2.4, 0.78, 0.92, TREE_TINTS, () => [
    (rand() * 2 - 1) * (halfFloor + 1.7),
    -6.45 + rand() * 0.5,
  ])

  // Shrubs along side/back borders and front lawn flanks.
  const shrubCount = Math.max(8, Math.round(totalWidth / 2.6))
  placeInBand('shrub', shrubCount, 1.1, 0.72, 1.1, SHRUB_TINTS, () => {
    const zone = rand()
    if (zone < 0.45) {
      return [(rand() * 2 - 1) * (halfFloor + 2.2), -6.35 + rand() * 0.9]
    }
    if (zone < 0.75) {
      const side = rand() < 0.5 ? -1 : 1
      return [side * (halfFloor + 2.05 + rand() * 0.75), -5.8 + rand() * 11.4]
    }
    const side = rand() < 0.5 ? -1 : 1
    return [side * (3.5 + rand() * Math.max(1.5, halfFloor - 2.4)), 5.3 + rand() * 1.35]
  })

  // Decorative garden stones.
  const rockCount = Math.max(6, Math.round(totalWidth / 4))
  placeInBand('rock', rockCount, 1.0, 0.7, 1.2, ROCK_TINTS, () => {
    const side = rand() < 0.5 ? -1 : 1
    if (rand() < 0.5) {
      return [side * (3.25 + rand() * Math.max(1.2, halfFloor - 1.5)), 5.15 + rand() * 1.55]
    }
    return [side * (halfFloor + 2.0 + rand() * 0.8), -5.7 + rand() * 11.1]
  })

  // Subtle entrance walkway lamps flanking the front terrace.
  props.push(
    { kind: 'lamp', x: -3.2, z: 5.35, scale: 1, rotation: 0, tint: '#ffe599' },
    { kind: 'lamp', x: 3.2, z: 5.35, scale: 1, rotation: 0, tint: '#ffe599' },
  )

  return props
}

interface Point {
  x: number
  z: number
}

const FRONT_LANE_Z = 2.15
const CENTRAL_LANE_Z = -0.45
const BACK_LANE_Z = -3.3
const WALK_SPEED = 1.3

function simplify(points: Point[]): Point[] {
  const result: Point[] = []
  for (const point of points) {
    const last = result[result.length - 1]
    if (!last || Math.hypot(point.x - last.x, point.z - last.z) > 0.02) result.push(point)
  }
  return result.length > 1 ? result : [points[0], points[0]]
}

function nearestLane(x: number, roomX: number): number {
  let best = WALK_LANES[0]
  let bestDistance = Infinity
  for (const offset of WALK_LANES) {
    const distance = Math.abs(roomX + offset - x)
    if (distance < bestDistance) {
      bestDistance = distance
      best = offset
    }
  }
  return roomX + best
}

// Three short segments at most: chair to a walkable lane, along the central aisle,
// then straight to the destination. Cross-division trips reuse the same doorway.
function routeTo(roomX: number, chair: Point, destRoomX: number, destX: number, destZ: number): Point[] {
  const points: Point[] = [chair]
  if (destRoomX === roomX && chair.z > 0 && destZ > FRONT_LANE_Z - 0.4) {
    points.push(
      { x: chair.x, z: FRONT_LANE_Z },
      { x: destX, z: FRONT_LANE_Z },
      { x: destX, z: destZ },
    )
    return simplify(points)
  }
  if (chair.z > 0) {
    const entry = nearestLane(chair.x, roomX)
    points.push({ x: entry, z: chair.z }, { x: entry, z: CENTRAL_LANE_Z })
  } else {
    points.push({ x: chair.x, z: CENTRAL_LANE_Z })
  }
  const exit = nearestLane(destX, destRoomX)
  points.push(
    { x: exit, z: CENTRAL_LANE_Z },
    { x: exit, z: destZ },
    { x: destX, z: destZ },
  )
  return simplify(points)
}

function routePosition(points: Point[], progress: number): { x: number; z: number; facingY: number } {
  const total = points.slice(1).reduce((sum, point, index) => {
    return sum + Math.hypot(point.x - points[index].x, point.z - points[index].z)
  }, 0)
  if (total < 0.01) return { x: points[0].x, z: points[0].z, facingY: 0 }

  let remaining = Math.min(Math.max(progress, 0), 1) * total
  for (let index = 1; index < points.length; index++) {
    const a = points[index - 1]
    const b = points[index]
    const length = Math.hypot(b.x - a.x, b.z - a.z)
    if (remaining > length && index < points.length - 1) {
      remaining -= length
      continue
    }
    const t = length < 0.001 ? 0 : Math.min(remaining / length, 1)
    const dx = b.x - a.x
    const dz = b.z - a.z
    return {
      x: a.x + dx * t,
      z: a.z + dz * t,
      facingY: Math.hypot(dx, dz) > 0.001 ? Math.atan2(-dx, -dz) : 0,
    }
  }
  const last = points[points.length - 1]
  return { x: last.x, z: last.z, facingY: 0 }
}

function routeLength(points: Point[]): number {
  return points.slice(1).reduce((sum, point, index) => {
    return sum + Math.hypot(point.x - points[index].x, point.z - points[index].z)
  }, 0)
}

interface IdleTarget {
  x: number
  z: number
  seated: boolean
  facingY: number
}

function idleTarget(roomConfig: { x: number; theme: string }, phase: number): IdleTarget {
  if (roomConfig.theme === 'lounge' || roomConfig.theme === 'board') {
    const offsets = [-0.55, 0, 0.55]
    const offset = offsets[Math.floor((phase / (Math.PI * 2)) * offsets.length) % offsets.length]
    return { x: roomConfig.x - 1.7 + offset, z: 3.3, seated: true, facingY: Math.PI }
  }
  return {
    x: roomConfig.x + 1.7,
    z: 2.55,
    seated: false,
    facingY: Math.PI,
  }
}

export function computeAgentActivity(input: AgentActivityInput): AgentActivityPose {
  const { status, room, chairX, chairZ, isOrchestrator, phase, time, still } = input

  const seatedAtChair: AgentActivityPose = {
    x: chairX,
    z: chairZ,
    facingY: 0,
    walking: false,
    walkCycle: 0,
    seated: true,
    prop: 'none',
  }

  if (still || status === 'offline' || status === 'working') return seatedAtChair

  const roomConfig = ROOMS.find((candidate) => candidate.id === room) ?? ROOMS[0]
  const chair: Point = { x: chairX, z: chairZ }

  if (status === 'blocked') {
    const pace = Math.sin(time * 1.5 + phase)
    return {
      x: Math.min(Math.max(chairX + pace * 0.42, roomConfig.x - 3.4), roomConfig.x + 3.4),
      z: chairZ + 0.26 + Math.cos(time * 1.5 + phase) * 0.08,
      facingY: pace >= 0 ? -Math.PI / 2 : Math.PI / 2,
      walking: true,
      walkCycle: time * 6.4 + phase,
      seated: false,
      prop: 'none',
    }
  }

  let dest: { points: Point[]; seated: boolean; facingY: number }
  if (status === 'reviewing') {
    const board = ROOMS.find((candidate) => candidate.id === boardRoomId()) ?? roomConfig
    const turn = Math.floor(((((phase % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) / (Math.PI * 2)) * 4)
    const offsets = [-1.2, -0.6, 0, 0.6, 1.2]
    const boardSpot = isOrchestrator ? 0 : offsets[turn % offsets.length]
    dest = {
      points: routeTo(roomConfig.x, chair, board.x, board.x + boardSpot, BACK_LANE_Z),
      seated: false,
      facingY: 0,
    }
  } else {
    const target = idleTarget(roomConfig, phase)
    dest = {
      points: routeTo(roomConfig.x, chair, roomConfig.x, target.x, target.z),
      seated: target.seated,
      facingY: target.facingY,
    }
  }

  const travel = routeLength(dest.points) / WALK_SPEED
  const deskPause = 3.5
  const destPause = status === 'reviewing' ? 4.5 : 6
  const settle = 1.5
  const cycle = deskPause + travel * 2 + destPause + settle
  const offset = (phase / (Math.PI * 2)) * cycle
  const u = ((time + offset) % cycle + cycle) % cycle

  const prop: 'paper' | 'mug' = status === 'reviewing' ? 'paper' : 'mug'

  if (u < deskPause || u >= deskPause + travel * 2 + destPause) {
    return { ...seatedAtChair, prop }
  }

  const destTop = dest.points[dest.points.length - 1]

  if (u < deskPause + travel) {
    const position = routePosition(dest.points, (u - deskPause) / travel)
    return {
      x: position.x,
      z: position.z,
      facingY: position.facingY,
      walking: true,
      walkCycle: time * 7 + phase,
      seated: false,
      prop,
    }
  }

  if (u < deskPause + travel + destPause) {
    return {
      x: destTop.x,
      z: destTop.z,
      facingY: dest.facingY + Math.sin(time * 0.8 + phase) * 0.1,
      walking: false,
      walkCycle: 0,
      seated: dest.seated,
      prop,
    }
  }

  const back = [...dest.points].reverse()
  const position = routePosition(back, (u - deskPause - travel - destPause) / travel)
  return {
    x: position.x,
    z: position.z,
    facingY: position.facingY,
    walking: true,
    walkCycle: time * 7 + phase,
    seated: false,
    prop,
  }
}

const ORCHESTRATOR_LANE_Z = 2.15
const ORCHESTRATOR_VISIT_Z = 2.55
const ORCHESTRATOR_SPEED = 1.25
// Walks around the command desk instead of through it.
const ORCHESTRATOR_BYPASS_X = 2.0

function orchestratorRoute(room: { x: number }): Point[] {
  const bypassX = room.x < ORCHESTRATOR_HOME.x ? -ORCHESTRATOR_BYPASS_X : ORCHESTRATOR_BYPASS_X
  return simplify([
    { x: ORCHESTRATOR_HOME.x, z: ORCHESTRATOR_HOME.z },
    { x: bypassX, z: ORCHESTRATOR_HOME.z },
    { x: bypassX, z: ORCHESTRATOR_LANE_Z },
    { x: room.x, z: ORCHESTRATOR_LANE_Z },
    { x: room.x, z: ORCHESTRATOR_VISIT_Z },
  ])
}

export function computeOrchestratorActivity(input: OrchestratorActivityInput): AgentActivityPose {
  const { status, phase, time, still } = input
  const home = { x: ORCHESTRATOR_HOME.x, z: ORCHESTRATOR_HOME.z }

  if (still || status === 'offline') {
    return {
      x: home.x,
      z: home.z,
      facingY: 0,
      walking: false,
      walkCycle: 0,
      seated: false,
      prop: 'none',
    }
  }

  if (status === 'blocked') {
    const pace = Math.sin(time * 1.4 + phase)
    return {
      x: home.x + pace * 0.35,
      z: home.z + Math.cos(time * 1.4 + phase) * 0.08,
      facingY: pace >= 0 ? -Math.PI / 2 : Math.PI / 2,
      walking: true,
      walkCycle: time * 6 + phase,
      seated: false,
      prop: 'none',
    }
  }

  // Tour the four divisions one at a time, always returning to the Direksi post.
  const routes = ROOMS.map((room) => orchestratorRoute(room))
  const travels = routes.map((route) => routeLength(route) / ORCHESTRATOR_SPEED)
  const homePause = 2.5
  const visitPause = 5
  const segments = travels.map((travel) => homePause + travel * 2 + visitPause)
  const total = segments.reduce((sum, segment) => sum + segment, 0)
  const offset = (phase / (Math.PI * 2)) * total
  let local = ((time + offset) % total + total) % total

  let index = 0
  for (let i = 0; i < segments.length; i++) {
    if (local < segments[i]) {
      index = i
      break
    }
    local -= segments[i]
  }
  if (index >= segments.length) index = segments.length - 1

  const route = routes[index]
  const travel = travels[index]
  const prop: 'paper' | 'none' = status === 'reviewing' ? 'paper' : 'none'

  if (local < homePause) {
    return {
      x: home.x,
      z: home.z,
      facingY: Math.sin(time * 0.6 + phase) * 0.12,
      walking: false,
      walkCycle: 0,
      seated: false,
      prop: 'none',
    }
  }

  if (local < homePause + travel) {
    const position = routePosition(route, (local - homePause) / travel)
    return {
      x: position.x,
      z: position.z,
      facingY: position.facingY,
      walking: true,
      walkCycle: time * 7 + phase,
      seated: false,
      prop,
    }
  }

  if (local < homePause + travel + visitPause) {
    const dest = route[route.length - 1]
    return {
      x: dest.x,
      z: dest.z,
      facingY: Math.sin(time * 0.9 + phase) * 0.14,
      walking: false,
      walkCycle: 0,
      seated: false,
      prop,
    }
  }

  const back = [...route].reverse()
  const position = routePosition(back, (local - homePause - travel - visitPause) / travel)
  return {
    x: position.x,
    z: position.z,
    facingY: position.facingY,
    walking: true,
    walkCycle: time * 7 + phase,
    seated: false,
    prop,
  }
}
