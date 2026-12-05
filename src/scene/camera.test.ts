import { expect, test } from 'bun:test'
import { clampPanTarget, clampZoom, MAX_ZOOM, MIN_ZOOM, panLimits, roomPreset } from './camera.ts'

test('clampZoom bounds zoom within min and max limits', () => {
  expect(clampZoom(0.1)).toBe(MIN_ZOOM)
  expect(clampZoom(1.4)).toBe(1.4)
  expect(clampZoom(99)).toBe(MAX_ZOOM)
  expect(clampZoom(Number.NaN)).toBe(1)
})

test('clampPanTarget scales with division count and keeps camera target inside diorama bounds', () => {
  const limits = panLimits()
  expect(limits.maxX).toBe(20)
  expect(limits.minX).toBe(-20)
  expect(clampPanTarget(-50, 10, 40)).toEqual({ x: limits.minX, y: 2.5, z: 8 })
  expect(clampPanTarget(50, -5, -40)).toEqual({ x: limits.maxX, y: 0, z: -8 })
  expect(clampPanTarget(3, 0.85, 0.25)).toEqual({ x: 3, y: 0.85, z: 0.25 })
})

test('roomPreset returns valid targets for all and each room including riset', () => {
  const all = roomPreset('all')
  expect(all.target).toEqual({ x: 0, y: 0.85, z: 0.25 })
  expect(all.width).toBeGreaterThan(36)
  const bizdev = roomPreset('bizdev')
  expect(bizdev.target.x).toBe(-12)
  expect(bizdev.width).toBeLessThan(all.width)
  const riset = roomPreset('riset')
  expect(riset.target.x).toBe(12)
  const markas = roomPreset('markas')
  expect(markas.target.x).toBe(0)
  expect(markas.target.z).toBe(4.8)
  expect(markas.width).toBeLessThan(all.width)
})
