import type { Object3D } from 'three'
import type { AgentStatus, Room } from '../../lib/types.ts'
import { computeAgentActivity, computeOrchestratorActivity } from './activity.ts'

export interface PoseTarget {
  group: Object3D
  body: Object3D
  headGroup: Object3D
  legLeft: Object3D
  legRight: Object3D
  armLeft: Object3D
  armRight: Object3D
  elbowLeft: Object3D
  elbowRight: Object3D
  mug: Object3D
  paper: Object3D
  headset: Object3D
  sleepBubble: Object3D
  isOrchestrator: boolean
  room: Room
  status: AgentStatus
  phase: number
}

export function poseAgent(
  state: PoseTarget,
  home: { x: number; z: number },
  time: number,
  still: boolean,
): void {
  const { body, headGroup, legLeft, legRight, armLeft, armRight, elbowLeft, elbowRight, mug } =
    state
  const activity = state.isOrchestrator
    ? computeOrchestratorActivity({
        status: state.status,
        phase: state.phase,
        time,
        still,
      })
    : computeAgentActivity({
        status: state.status,
        room: state.room,
        chairX: home.x,
        chairZ: home.z,
        isOrchestrator: state.isOrchestrator,
        phase: state.phase,
        time,
        still,
      })

  state.group.position.set(activity.x, 0, activity.z)
  state.group.rotation.y = activity.facingY
  body.position.set(0, activity.seated ? -0.06 : 0.04, activity.seated ? -0.07 : 0)
  body.rotation.x = 0
  headGroup.rotation.set(0, 0, 0)
  armLeft.rotation.x = 0.1
  armRight.rotation.x = 0.1
  elbowLeft.rotation.x = 0.1
  elbowRight.rotation.x = 0.1
  state.paper.visible = false
  state.mug.visible = false
  state.headset.visible = false
  state.sleepBubble.visible = false

  if (activity.seated) {
    legLeft.rotation.x = 1.35
    legRight.rotation.x = 1.35
  } else if (activity.walking) {
    const stride = Math.sin(activity.walkCycle) * 0.55
    legLeft.rotation.x = stride
    legRight.rotation.x = -stride
    legLeft.rotation.z = 0
    legRight.rotation.z = 0
    body.position.y += Math.abs(Math.cos(activity.walkCycle)) * 0.035
  } else {
    legLeft.rotation.x = 0
    legRight.rotation.x = 0
  }

  switch (state.status) {
    case 'working': {
      const beat = still ? 0 : Math.sin(time * 9 + state.phase) * 0.15
      body.rotation.x = -0.07
      headGroup.rotation.x = 0.08
      headGroup.rotation.y = still ? 0 : Math.sin(time * 1.4 + state.phase) * 0.08
      armLeft.rotation.x = 0.85 + beat
      elbowLeft.rotation.x = 0.48 - beat
      armRight.rotation.x = 0.85 - beat
      elbowRight.rotation.x = 0.48 + beat
      state.headset.visible = true
      break
    }
    case 'reviewing': {
      const swing = activity.walking ? Math.sin(activity.walkCycle) * 0.25 : 0
      body.rotation.x = activity.walking ? 0.06 : 0.1
      headGroup.rotation.x = 0.18 + (still ? 0 : Math.sin(time * 1.6 + state.phase) * 0.05)
      armLeft.rotation.x = 0.78 + swing
      elbowLeft.rotation.x = 0.72
      armRight.rotation.x = 0.78 - swing
      elbowRight.rotation.x = 0.72
      state.paper.visible = true
      break
    }
    case 'idle': {
      const awayFromDesk =
        activity.seated &&
        (Math.abs(activity.x - home.x) > 0.1 || Math.abs(activity.z - home.z) > 0.1)
      const sipping = !still && !activity.walking && activity.seated
      const sip = sipping ? Math.sin(time * 1.4 + state.phase) * 0.14 : 0
      const swing = activity.walking ? Math.sin(activity.walkCycle) * 0.35 : 0
      body.rotation.x = awayFromDesk ? -0.16 : 0.03
      headGroup.rotation.x = awayFromDesk ? -0.08 : 0
      headGroup.rotation.y = still ? 0 : Math.sin(time * 0.6 + state.phase) * 0.18
      armLeft.rotation.x = 0.15 + swing
      elbowLeft.rotation.x = 0.15
      armRight.rotation.x = 0.96 + sip
      elbowRight.rotation.x = 1.32 + sip
      state.mug.visible = true
      break
    }
    case 'blocked': {
      const swing = activity.walking ? Math.sin(activity.walkCycle) * 0.4 : 0
      headGroup.rotation.z = still ? 0.08 : Math.sin(time * 2.4 + state.phase) * 0.09
      headGroup.rotation.y = still ? 0 : Math.sin(time * 1.3 + state.phase) * 0.18
      armLeft.rotation.x = 0.42 + swing
      elbowLeft.rotation.x = 1.05
      armRight.rotation.x = 0.42 - swing
      elbowRight.rotation.x = 1.05
      break
    }
    case 'offline': {
      body.rotation.x = 0.08
      headGroup.rotation.x = 0.22
      headGroup.rotation.z = 0.12
      armLeft.rotation.x = 0.04
      armRight.rotation.x = 0.04
      elbowLeft.rotation.x = 0.12
      elbowRight.rotation.x = 0.12
      state.sleepBubble.visible = true
      state.sleepBubble.position.y = 1.86 + (still ? 0 : Math.sin(time * 1.4 + state.phase) * 0.04)
      break
    }
  }

  mug.rotation.x = -(body.rotation.x + armRight.rotation.x + elbowRight.rotation.x)
}

export function agentActivityForStatus(status: AgentStatus): string {
  if (status === 'offline') return 'Offline'
  if (status === 'blocked') return 'Terhambat'
  switch (status) {
    case 'working':
      return 'Kerja'
    case 'reviewing':
      return 'Review'
    case 'idle':
      return 'Santai'
  }
}
