import { expect, test } from 'bun:test'
import { Group } from 'three'
import type { AgentStatus } from '../../lib/types.ts'
import { poseAgent, type PoseTarget } from './agent-pose.ts'

function target(status: AgentStatus, isOrchestrator = false): PoseTarget {
  return {
    group: new Group(),
    body: new Group(),
    headGroup: new Group(),
    legLeft: new Group(),
    legRight: new Group(),
    armLeft: new Group(),
    armRight: new Group(),
    elbowLeft: new Group(),
    elbowRight: new Group(),
    mug: new Group(),
    paper: new Group(),
    headset: new Group(),
    sleepBubble: new Group(),
    isOrchestrator,
    room: 'bizdev',
    status,
    phase: 0,
  }
}

test('poses worked states with their props and accessories', () => {
  const working = target('working')
  poseAgent(working, { x: -10, z: 1 }, 2, false)
  expect(working.headset.visible).toBe(true)
  expect(working.mug.visible).toBe(false)
  expect(working.group.position.x).toBe(-10)

  const idle = target('idle')
  poseAgent(idle, { x: -10, z: 1 }, 2, false)
  expect(idle.mug.visible).toBe(true)

  const offline = target('offline')
  poseAgent(offline, { x: 0, z: 0 }, 2, false)
  expect(offline.sleepBubble.visible).toBe(true)
  expect(offline.headset.visible).toBe(false)

  const boss = target('reviewing', true)
  poseAgent(boss, { x: 0, z: 3.7 }, 2, false)
  expect(boss.paper.visible).toBe(true)
})
