import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { AgentStatus, Room, Snapshot } from '../../lib/types.ts'
import {
  deskViews,
  ROOMS,
  ROOM_DEPTH,
  SEATS_PER_ROOM,
  seatPosition,
  type DeskView,
  type RoomConfig,
} from './layout.ts'

export interface OfficeOptions {
  mobile: boolean
  reducedMotion?: boolean
  onSelect?: (agentId: string) => void
}

export interface OfficeHandle {
  setSnapshot(snapshot: Snapshot): void
  setRoom(room: Room | 'all'): void
  resize(): void
  dispose(): void
}

interface AgentVisual {
  room: Room
  seat: number
  color: string
  status: AgentStatus
  group: THREE.Group
  body: THREE.Group
  armLeft: THREE.Group
  armRight: THREE.Group
  elbowLeft: THREE.Group
  elbowRight: THREE.Group
  paper: THREE.Mesh
  mug: THREE.Mesh
  bang: THREE.Group
  shirt: THREE.MeshLambertMaterial
  skin: THREE.MeshLambertMaterial
  hair: THREE.MeshLambertMaterial
  pants: THREE.MeshLambertMaterial
  bubble: THREE.Sprite
  bubbleCanvas: HTMLCanvasElement
  bubbleTexture: THREE.CanvasTexture
  title: string
  phase: number
}

const ROOM_HEIGHT = 3
const FLOOR_THICKNESS = 0.3
const ISO_DISTANCE = 24
const CHAIR_Z = 0.95
const BUBBLE_WIDTH = 256
const BUBBLE_HEIGHT = 64

// Shared low-poly avatar kit; body materials are per agent so offline dimming stays isolated.
const headGeometry = new THREE.SphereGeometry(0.2, 16, 12)
const hairGeometry = new THREE.SphereGeometry(0.21, 12, 8)
const cupGeometry = new THREE.CylinderGeometry(0.06, 0.05, 0.12, 8)
const hitMaterial = new THREE.MeshBasicMaterial({ visible: false })

function buildChairGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = []
  const add = (x: number, y: number, z: number, width: number, height: number, depth: number): void => {
    const part = new THREE.BoxGeometry(width, height, depth)
    part.translate(x, y, z)
    parts.push(part)
  }
  add(0, 0.03, 0, 0.55, 0.06, 0.55)
  add(0, 0.24, 0, 0.09, 0.42, 0.09)
  add(0, 0.48, 0, 0.62, 0.1, 0.62)
  add(0, 0.76, 0.27, 0.62, 0.5, 0.1)

  const merged = mergeGeometries(parts)
  for (const part of parts) part.dispose()
  if (!merged) throw new Error('Failed to merge chair geometry')
  return merged
}

// One shared chair mesh per seat keeps the avatar and empty-desk draw count low.
const chairGeometry = buildChairGeometry()

function phaseFor(id: string): number {
  let hash = 0
  for (let index = 0; index < id.length; index++) {
    hash = (hash * 31 + id.charCodeAt(index)) % 997
  }
  return (hash / 997) * Math.PI * 2
}

function roundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): void {
  ctx.beginPath()
  ctx.moveTo(x + radius, y)
  ctx.arcTo(x + width, y, x + width, y + height, radius)
  ctx.arcTo(x + width, y + height, x, y + height, radius)
  ctx.arcTo(x, y + height, x, y, radius)
  ctx.arcTo(x, y, x + width, y, radius)
  ctx.closePath()
}

function wrapTitle(ctx: CanvasRenderingContext2D, title: string): string[] {
  const maxWidth = BUBBLE_WIDTH - 28
  const words = title.split(' ')
  const lines: string[] = []
  let line = ''
  for (const word of words) {
    const next = line ? `${line} ${word}` : word
    if (line && ctx.measureText(next).width > maxWidth) {
      lines.push(line)
      line = word
    } else {
      line = next
    }
  }
  if (line) lines.push(line)

  if (lines.length > 2) {
    let tail = lines.slice(1).join(' ')
    while (tail.length > 1 && ctx.measureText(`${tail}…`).width > maxWidth) tail = tail.slice(0, -1)
    return [lines[0], `${tail}…`]
  }

  return lines.map((entry) => {
    let fitted = entry
    while (fitted.length > 1 && ctx.measureText(fitted).width > maxWidth) fitted = fitted.slice(0, -1)
    return fitted
  })
}

function drawBubble(canvas: HTMLCanvasElement, texture: THREE.CanvasTexture, title: string): void {
  const ctx = canvas.getContext('2d')
  if (!ctx) return

  ctx.clearRect(0, 0, BUBBLE_WIDTH, BUBBLE_HEIGHT)
  roundedRect(ctx, 1.5, 1.5, BUBBLE_WIDTH - 3, BUBBLE_HEIGHT - 3, 14)
  ctx.fillStyle = '#fffaf3'
  ctx.fill()
  ctx.strokeStyle = '#d8c4a8'
  ctx.lineWidth = 2
  ctx.stroke()

  ctx.fillStyle = '#2b2118'
  ctx.font = '600 24px "Segoe UI", system-ui, sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const lines = wrapTitle(ctx, title)
  if (lines.length === 1) {
    ctx.fillText(lines[0], BUBBLE_WIDTH / 2, BUBBLE_HEIGHT / 2 + 1)
  } else {
    ctx.fillText(lines[0], BUBBLE_WIDTH / 2, 22)
    ctx.fillText(lines[1], BUBBLE_WIDTH / 2, 44)
  }
  texture.needsUpdate = true
}

// Warm isometric diorama with live agent avatars, status poses, and task bubbles.
export function createOffice(canvas: HTMLCanvasElement, options: OfficeOptions): OfficeHandle {
  const { mobile, reducedMotion = false } = options

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !mobile })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, mobile ? 1.5 : 2))
  renderer.shadowMap.enabled = false

  const scene = new THREE.Scene()
  scene.background = new THREE.Color('#f3e6d2')

  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200)

  scene.add(new THREE.HemisphereLight('#fff6e6', '#b58a63', 1.15))
  const sun = new THREE.DirectionalLight('#fff1d8', 1.5)
  sun.position.set(18, 30, 12)
  scene.add(sun)

  const unitBox = new THREE.BoxGeometry(1, 1, 1)
  const rugGeometry = new THREE.PlaneGeometry(1, 1)
  const potGeometry = new THREE.CylinderGeometry(0.3, 0.38, 0.5, 8)
  const leafGeometry = new THREE.IcosahedronGeometry(0.46, 0)

  const lambertMaterials = new Map<string, THREE.MeshLambertMaterial>()
  const basicMaterials = new Map<string, THREE.MeshBasicMaterial>()

  function lambert(color: string): THREE.MeshLambertMaterial {
    let material = lambertMaterials.get(color)
    if (!material) {
      material = new THREE.MeshLambertMaterial({ color })
      lambertMaterials.set(color, material)
    }
    return material
  }

  function basic(color: string): THREE.MeshBasicMaterial {
    let material = basicMaterials.get(color)
    if (!material) {
      material = new THREE.MeshBasicMaterial({ color })
      basicMaterials.set(color, material)
    }
    return material
  }

  function boxWith(
    parent: THREE.Object3D,
    material: THREE.Material,
    x: number,
    y: number,
    z: number,
    width: number,
    height: number,
    depth: number,
  ): THREE.Mesh {
    const mesh = new THREE.Mesh(unitBox, material)
    mesh.scale.set(width, height, depth)
    mesh.position.set(x, y, z)
    parent.add(mesh)
    return mesh
  }

  type BoxBatches = Map<THREE.Material, THREE.Matrix4[]>

  function batchBox(
    batches: BoxBatches,
    material: THREE.Material,
    x: number,
    y: number,
    z: number,
    width: number,
    height: number,
    depth: number,
  ): void {
    let matrices = batches.get(material)
    if (!matrices) {
      matrices = []
      batches.set(material, matrices)
    }
    matrices.push(
      new THREE.Matrix4().compose(
        new THREE.Vector3(x, y, z),
        new THREE.Quaternion(),
        new THREE.Vector3(width, height, depth),
      ),
    )
  }

  // One instanced draw per material per room replaces hundreds of desk/cabinet meshes.
  function flushBoxes(parent: THREE.Object3D, batches: BoxBatches): void {
    for (const [material, matrices] of batches) {
      const mesh = new THREE.InstancedMesh(unitBox, material, matrices.length)
      for (let index = 0; index < matrices.length; index++) mesh.setMatrixAt(index, matrices[index])
      mesh.instanceMatrix.needsUpdate = true
      parent.add(mesh)
    }
  }

  function addRug(parent: THREE.Object3D, room: RoomConfig): void {
    const rug = new THREE.Mesh(rugGeometry, lambert(room.rug))
    rug.rotation.x = -Math.PI / 2
    rug.scale.set(room.width * 0.8, ROOM_DEPTH * 0.86, 1)
    rug.position.set(room.x, 0.015, 0)
    parent.add(rug)
  }

  function addWorkstationBoxes(batches: BoxBatches, x: number, z: number, accent: string): void {
    batchBox(batches, lambert('#b07a50'), x, 0.84, z, 2.2, 0.12, 1.1)
    batchBox(batches, lambert('#8a5d3b'), x - 0.96, 0.42, z, 0.12, 0.84, 1)
    batchBox(batches, lambert('#8a5d3b'), x + 0.96, 0.42, z, 0.12, 0.84, 1)

    batchBox(batches, lambert('#2b2118'), x, 0.93, z - 0.3, 0.44, 0.06, 0.26)
    batchBox(batches, lambert('#2b2118'), x, 1.06, z - 0.3, 0.1, 0.32, 0.1)
    batchBox(batches, lambert('#2b2118'), x, 1.4, z - 0.3, 0.76, 0.46, 0.06)
    batchBox(batches, basic(accent), x, 1.4, z - 0.265, 0.62, 0.34, 0.012)
  }

  function addPlant(parent: THREE.Object3D, x: number, z: number): void {
    const pot = new THREE.Mesh(potGeometry, lambert('#a85c3c'))
    pot.position.set(x, 0.25, z)
    parent.add(pot)

    const leaves = new THREE.Mesh(leafGeometry, lambert('#4f7d45'))
    leaves.position.set(x, 0.82, z)
    leaves.scale.set(1, 1.2, 1)
    parent.add(leaves)
  }

  function addCabinetBoxes(batches: BoxBatches, x: number, z: number, accent: string): void {
    batchBox(batches, lambert('#9b6b45'), x, 0.5, z, 1.8, 1, 0.55)
    batchBox(batches, lambert(accent), x - 0.55, 1.12, z, 0.22, 0.24, 0.34)
    batchBox(batches, lambert('#f2b134'), x - 0.28, 1.1, z, 0.18, 0.2, 0.3)
    batchBox(batches, lambert('#3a86ff'), x + 0.02, 1.14, z, 0.2, 0.28, 0.32)
  }

  const roomGroups = new Map<Room, THREE.Group>()
  const deskChairs = new Map<string, THREE.Object3D>()

  for (const room of ROOMS) {
    const group = new THREE.Group()
    roomGroups.set(room.id, group)
    const boxes: BoxBatches = new Map()

    const floor = new THREE.Mesh(unitBox, lambert(room.floor))
    floor.scale.set(room.width, FLOOR_THICKNESS, ROOM_DEPTH)
    floor.position.set(room.x, -FLOOR_THICKNESS / 2, 0)
    group.add(floor)

    addRug(group, room)

    for (let seat = 1; seat <= SEATS_PER_ROOM; seat++) {
      const position = seatPosition(room.id, seat)
      addWorkstationBoxes(boxes, position.x, position.z, room.rug)

      const chair = new THREE.Mesh(chairGeometry, lambert('#5b4a3a'))
      chair.position.set(position.x, 0, position.z + CHAIR_Z)
      group.add(chair)
      deskChairs.set(`${room.id}:${seat}`, chair)
    }

    addPlant(group, room.x - room.width / 2 + 0.55, ROOM_DEPTH / 2 - 0.75)
    addCabinetBoxes(boxes, room.x + room.width / 2 - 1.15, ROOM_DEPTH / 2 - 0.35, room.rug)
    flushBoxes(group, boxes)

    scene.add(group)
  }

  const agentStates = new Map<string, AgentVisual>()
  const agentsRoot = new THREE.Group()
  scene.add(agentsRoot)

  let mode: Room | 'all' = 'all'
  let aspect = 1

  function frameWidth(): number {
    if (mode !== 'all') return ROOMS.find((room) => room.id === mode)?.width ?? ROOMS[0].width
    const first = ROOMS[0]
    const last = ROOMS[ROOMS.length - 1]
    return last.x + last.width / 2 - (first.x - first.width / 2)
  }

  function applyFrustum(): void {
    const span = frameWidth()
    const margin = 1.14
    const neededWidth = ((span + ROOM_DEPTH) / Math.SQRT2) * margin
    const neededHeight = ((span + ROOM_DEPTH + ROOM_HEIGHT * 2) / Math.sqrt(6)) * margin
    const halfHeight = Math.max(neededHeight / 2, neededWidth / (2 * Math.max(aspect, 0.2)))
    const halfWidth = halfHeight * Math.max(aspect, 0.2)
    camera.left = -halfWidth
    camera.right = halfWidth
    camera.top = halfHeight
    camera.bottom = -halfHeight
    camera.updateProjectionMatrix()
  }

  function refreshAgentVisibility(): void {
    for (const state of agentStates.values()) {
      state.group.visible = mode === 'all' || state.room === mode
    }
  }

  function frame(): void {
    const targetX = mode === 'all' ? 0 : (ROOMS.find((room) => room.id === mode)?.x ?? 0)
    for (const [id, group] of roomGroups) group.visible = mode === 'all' || mode === id
    refreshAgentVisibility()
    camera.position.set(targetX + ISO_DISTANCE, ISO_DISTANCE, ISO_DISTANCE)
    camera.lookAt(targetX, 0.6, 0)
    applyFrustum()
    renderer.render(scene, camera)
  }

  function chairWorld(room: Room, seat: number): { x: number; z: number } {
    const position = seatPosition(room, seat)
    return { x: position.x, z: position.z + CHAIR_Z }
  }

  function bubbleHeight(seat: number, status: AgentStatus): number {
    if (status === 'blocked') return 2.9
    return seat % 2 === 0 ? 3 : 2.4
  }

  function createAgent(view: DeskView): AgentVisual {
    const group = new THREE.Group()
    group.userData.agentId = view.id

    const chair = new THREE.Mesh(chairGeometry, lambert('#5b4a3a'))
    group.add(chair)

    const shirt = new THREE.MeshLambertMaterial({ color: view.color })
    const skin = new THREE.MeshLambertMaterial({ color: '#e8b98f' })
    const hair = new THREE.MeshLambertMaterial({ color: '#3a2a20' })
    const pants = new THREE.MeshLambertMaterial({ color: '#4a3a2b' })

    const body = new THREE.Group()
    group.add(body)

    boxWith(body, pants, 0, 0.34, -0.16, 0.42, 0.42, 0.22)
    boxWith(body, shirt, 0, 1, 0, 0.52, 0.52, 0.3)

    const head = new THREE.Mesh(headGeometry, skin)
    head.position.set(0, 1.47, -0.03)
    head.scale.setScalar(0.95)
    body.add(head)

    const hairMesh = new THREE.Mesh(hairGeometry, hair)
    hairMesh.position.set(0, 1.53, 0.01)
    hairMesh.scale.set(1.02, 0.72, 1.02)
    body.add(hairMesh)

    function addArm(side: number): { shoulder: THREE.Group; elbow: THREE.Group } {
      const shoulder = new THREE.Group()
      shoulder.position.set(side * 0.3, 1.2, -0.02)
      boxWith(shoulder, shirt, 0, -0.11, 0, 0.11, 0.22, 0.11)

      const elbow = new THREE.Group()
      elbow.position.set(0, -0.22, 0)
      shoulder.add(elbow)
      // Bare forearm block doubles as the hand and saves a draw call per arm.
      boxWith(elbow, skin, 0, -0.1, 0, 0.1, 0.2, 0.1)

      body.add(shoulder)
      return { shoulder, elbow }
    }

    const leftArm = addArm(-1)
    const rightArm = addArm(1)
    const armLeft = leftArm.shoulder
    const armRight = rightArm.shoulder
    const elbowLeft = leftArm.elbow
    const elbowRight = rightArm.elbow

    const mug = new THREE.Mesh(cupGeometry, lambert('#fffaf3'))
    mug.position.set(0.02, -0.27, -0.03)
    elbowRight.add(mug)

    const paper = new THREE.Mesh(unitBox, lambert('#fffaf3'))
    paper.scale.set(0.44, 0.3, 0.02)
    paper.position.set(0, 1.03, -0.42)
    paper.rotation.x = -0.4
    body.add(paper)

    const bang = new THREE.Group()
    bang.position.set(0.2, 2.15, 0.35)
    boxWith(bang, basic('#e4572e'), 0, 0.09, 0, 0.12, 0.3, 0.08)
    boxWith(bang, basic('#e4572e'), 0, -0.14, 0, 0.12, 0.12, 0.08)
    group.add(bang)

    const hitbox = new THREE.Mesh(unitBox, hitMaterial)
    hitbox.scale.set(2, 2.2, 0.9)
    hitbox.position.set(0, 1, -0.05)
    group.add(hitbox)

    const bubbleCanvas = document.createElement('canvas')
    bubbleCanvas.width = BUBBLE_WIDTH
    bubbleCanvas.height = BUBBLE_HEIGHT
    const bubbleTexture = new THREE.CanvasTexture(bubbleCanvas)
    bubbleTexture.colorSpace = THREE.SRGBColorSpace
    const bubble = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: bubbleTexture, transparent: true, depthWrite: false }),
    )
    bubble.scale.set(3.4, 0.85, 1)
    // Adjacent columns use different bubble heights so labels in a row do not stack.
    bubble.position.set(0, bubbleHeight(view.seat, view.status), 0)
    group.add(bubble)

    const position = chairWorld(view.room, view.seat)
    group.position.set(position.x, 0, position.z)

    const state: AgentVisual = {
      room: view.room,
      seat: view.seat,
      color: view.color,
      status: view.status,
      group,
      body,
      armLeft,
      armRight,
      elbowLeft,
      elbowRight,
      paper,
      mug,
      bang,
      shirt,
      skin,
      hair,
      pants,
      bubble,
      bubbleCanvas,
      bubbleTexture,
      title: '',
      phase: phaseFor(view.id),
    }

    applyStatus(state)
    poseAgent(state, 0, true)
    agentsRoot.add(group)
    return state
  }

  function applyStatus(state: AgentVisual): void {
    const offline = state.status === 'offline'
    for (const material of [state.shirt, state.skin, state.hair, state.pants]) {
      material.transparent = offline
      material.opacity = offline ? 0.4 : 1
      material.depthWrite = !offline
      material.needsUpdate = true
    }
    state.bubble.material.opacity = offline ? 0.45 : 1
  }

  function poseAgent(state: AgentVisual, time: number, still: boolean): void {
    const { body, armLeft, armRight, elbowLeft, elbowRight, mug } = state
    body.rotation.x = 0
    armLeft.rotation.x = 0.1
    armRight.rotation.x = 0.1
    elbowLeft.rotation.x = 0.1
    elbowRight.rotation.x = 0.1
    state.paper.visible = false
    state.mug.visible = false
    state.bang.visible = false

    switch (state.status) {
      case 'working': {
        const beat = Math.sin(time * 8 + state.phase) * 0.16
        body.rotation.x = -0.08
        armLeft.rotation.x = 0.8 + beat
        elbowLeft.rotation.x = 0.45 - beat
        armRight.rotation.x = 0.8 - beat
        elbowRight.rotation.x = 0.45 + beat
        break
      }
      case 'reviewing': {
        body.rotation.x = 0.16
        armLeft.rotation.x = 0.8
        elbowLeft.rotation.x = 0.7
        armRight.rotation.x = 0.8
        elbowRight.rotation.x = 0.7
        state.paper.visible = true
        break
      }
      case 'idle': {
        const sip = still ? 0 : Math.sin(time * 1.3 + state.phase) * 0.14
        body.rotation.x = 0.05
        armLeft.rotation.x = 0.15
        elbowLeft.rotation.x = 0.15
        armRight.rotation.x = 1.0 + sip
        elbowRight.rotation.x = 1.4 + sip
        state.mug.visible = true
        break
      }
      case 'blocked': {
        state.bang.visible = still || Math.sin(time * 5 + state.phase) > -0.35
        break
      }
      case 'offline':
        break
    }

    // Keep the cup upright while the forearm rotates toward the face.
    mug.rotation.x = -(body.rotation.x + armRight.rotation.x + elbowRight.rotation.x)
  }

  function poseAll(time: number, still: boolean): void {
    for (const state of agentStates.values()) poseAgent(state, time, still)
  }

  function updateBubble(state: AgentVisual, title: string): void {
    if (state.title === title) return
    state.title = title
    drawBubble(state.bubbleCanvas, state.bubbleTexture, title)
  }

  function removeAgent(state: AgentVisual): void {
    agentsRoot.remove(state.group)
    state.bubbleTexture.dispose()
    state.bubble.material.dispose()
    state.shirt.dispose()
    state.skin.dispose()
    state.hair.dispose()
    state.pants.dispose()
  }

  let raf = 0
  let running = false
  let lastFrame = 0
  const minFrameDelta = 1000 / (mobile ? 30 : 60) - 1

  function loop(time: number): void {
    if (!running) return
    raf = requestAnimationFrame(loop)
    if (time - lastFrame < minFrameDelta) return
    lastFrame = time
    animateAgents(time / 1000)
    renderer.render(scene, camera)
  }

  function animateAgents(time: number): void {
    for (const state of agentStates.values()) {
      if (!state.group.visible || state.status === 'offline') continue
      poseAgent(state, time, false)
    }
  }

  function start(): void {
    if (running || reducedMotion || document.visibilityState === 'hidden') return
    running = true
    lastFrame = 0
    raf = requestAnimationFrame(loop)
  }

  function stop(): void {
    running = false
    if (raf) cancelAnimationFrame(raf)
    raf = 0
  }

  function onVisibilityChange(): void {
    if (document.visibilityState === 'hidden') {
      stop()
      return
    }
    renderer.render(scene, camera)
    start()
  }

  document.addEventListener('visibilitychange', onVisibilityChange)

  function resize(): void {
    const width = canvas.clientWidth
    const height = canvas.clientHeight
    if (width < 1 || height < 1) return
    aspect = width / height
    renderer.setSize(width, height, false)
    applyFrustum()
    renderer.render(scene, camera)
  }

  const raycaster = new THREE.Raycaster()
  const pointer = new THREE.Vector2()
  let press: { x: number; y: number } | null = null

  function onPointerDown(event: PointerEvent): void {
    press = { x: event.clientX, y: event.clientY }
  }

  function onPointerUp(event: PointerEvent): void {
    if (!press) return
    const dx = event.clientX - press.x
    const dy = event.clientY - press.y
    press = null
    if (dx * dx + dy * dy > 64) return

    const rect = canvas.getBoundingClientRect()
    if (rect.width < 1 || rect.height < 1) return
    pointer.set(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      -((event.clientY - rect.top) / rect.height) * 2 + 1,
    )
    raycaster.setFromCamera(pointer, camera)
    const targets: THREE.Object3D[] = []
    for (const state of agentStates.values()) {
      if (state.group.visible) targets.push(state.group)
    }
    const hits = raycaster.intersectObjects(targets, true)
    const hit = hits[0]
    if (!hit) return

    let node: THREE.Object3D | null = hit.object
    while (node && typeof node.userData.agentId !== 'string') node = node.parent
    if (node && typeof node.userData.agentId === 'string') options.onSelect?.(node.userData.agentId)
  }

  function onPointerCancel(): void {
    press = null
  }

  canvas.addEventListener('pointerdown', onPointerDown)
  canvas.addEventListener('pointerup', onPointerUp)
  canvas.addEventListener('pointercancel', onPointerCancel)

  frame()
  resize()
  start()

  return {
    setSnapshot(snapshot: Snapshot): void {
      const seen = new Set<string>()
      const occupied = new Set<string>()

      for (const room of ROOMS) {
        for (const view of deskViews(snapshot, room.id)) {
          seen.add(view.id)
          occupied.add(`${view.room}:${view.seat}`)
          let state = agentStates.get(view.id)

          if (!state) {
            state = createAgent(view)
            agentStates.set(view.id, state)
          } else {
            if (state.room !== view.room || state.seat !== view.seat) {
              state.room = view.room
              state.seat = view.seat
              const position = chairWorld(view.room, view.seat)
              state.group.position.set(position.x, 0, position.z)
            }
            if (state.color !== view.color) {
              state.color = view.color
              state.shirt.color.set(view.color)
            }
            if (state.status !== view.status) {
              state.status = view.status
              applyStatus(state)
              // Offline agents are skipped by the animation loop, so reset their pose here.
              poseAgent(state, performance.now() / 1000, reducedMotion)
            }
          }

          updateBubble(state, view.taskTitle)
          const height = bubbleHeight(view.seat, view.status)
          if (state.bubble.position.y !== height) state.bubble.position.y = height
          state.group.visible = mode === 'all' || view.room === mode
        }
      }

      for (const [id, state] of agentStates) {
        if (seen.has(id)) continue
        removeAgent(state)
        agentStates.delete(id)
      }

      for (const [key, chair] of deskChairs) chair.visible = !occupied.has(key)

      if (!running) {
        poseAll(reducedMotion ? 0 : performance.now() / 1000, reducedMotion)
        if (document.visibilityState !== 'hidden') renderer.render(scene, camera)
      }
    },
    setRoom(room: Room | 'all'): void {
      mode = room
      frame()
    },
    resize,
    dispose(): void {
      stop()
      document.removeEventListener('visibilitychange', onVisibilityChange)
      canvas.removeEventListener('pointerdown', onPointerDown)
      canvas.removeEventListener('pointerup', onPointerUp)
      canvas.removeEventListener('pointercancel', onPointerCancel)
      scene.traverse((object) => {
        if (object instanceof THREE.Sprite) {
          object.material.map?.dispose()
          object.material.dispose()
          return
        }
        if (!(object instanceof THREE.Mesh)) return
        if (object instanceof THREE.InstancedMesh) object.dispose()
        object.geometry.dispose()
        const material = object.material
        if (Array.isArray(material)) {
          for (const entry of material) entry.dispose()
        } else {
          material.dispose()
        }
      })
      agentStates.clear()
      renderer.dispose()
    },
  }
}
