import type { Room } from '../../lib/types.ts'
import { ORCHESTRATOR_ROOM, ROOMS, totalOfficeWidth } from './layout.ts'

export const MIN_ZOOM = 0.65
export const MAX_ZOOM = 2.8
export const ZOOM_STEP = 1.25

export interface PanLimits {
  minX: number
  maxX: number
  minY: number
  maxY: number
  minZ: number
  maxZ: number
}

export interface CameraPreset {
  target: { x: number; y: number; z: number }
  offset: { x: number; y: number; z: number }
  width: number
  height: number
}

export function panLimits(): PanLimits {
  const halfSpan = totalOfficeWidth() / 2 + 4
  return {
    minX: -halfSpan,
    maxX: halfSpan,
    minY: 0,
    maxY: 2.5,
    minZ: -8,
    maxZ: 8,
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max)
}

export function clampZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return 1
  return clamp(zoom, MIN_ZOOM, MAX_ZOOM)
}

export function clampPanTarget(x: number, y: number, z: number): { x: number; y: number; z: number } {
  const limits = panLimits()
  return {
    x: clamp(Number.isFinite(x) ? x : 0, limits.minX, limits.maxX),
    y: clamp(Number.isFinite(y) ? y : 0.85, limits.minY, limits.maxY),
    z: clamp(Number.isFinite(z) ? z : 0.25, limits.minZ, limits.maxZ),
  }
}

export function roomPreset(mode: Room | 'all'): CameraPreset {
  if (mode === ORCHESTRATOR_ROOM) {
    return {
      target: { x: 0, y: 0.8, z: 3.1 },
      offset: { x: 12, y: 11.55, z: 11.75 },
      width: 9.8,
      height: 11.4,
    }
  }
  const room = mode === 'all' ? null : ROOMS.find((candidate) => candidate.id === mode)
  if (!room) {
    return {
      target: { x: 0, y: 0.85, z: 0.25 },
      offset: { x: 14.5, y: 12.65, z: 14.25 },
      width: totalOfficeWidth() + 7.6,
      height: 17.6,
    }
  }
  return {
    target: { x: room.x, y: 0.65, z: 0.25 },
    offset: { x: 12, y: 11.55, z: 11.75 },
    width: 9.8,
    height: 11.4,
  }
}
