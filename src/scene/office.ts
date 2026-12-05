import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { AgentStatus, Room, Snapshot } from '../../lib/types.ts'
import {
  clampPanTarget,
  clampZoom,
  MAX_ZOOM,
  MIN_ZOOM,
  roomPreset,
  ZOOM_STEP,
} from './camera.ts'
import { computeAgentActivity, computeOrchestratorActivity, generateCourtyardProps } from './activity.ts'
import {
  boardRoomId,
  CHAIR_Z,
  DESK_WIDTH,
  deskViews,
  ORCHESTRATOR_DESK,
  ORCHESTRATOR_HOME,
  orchestratorView,
  ROOMS,
  ROOM_DEPTH,
  roomDividerPositions,
  seatPosition,
  totalOfficeWidth,
  type DeskView,
  type RoomConfig,
} from './layout.ts'

export interface OfficeOptions {
  mobile: boolean
  reducedMotion?: boolean
  onSelect?: (agentId: string) => void
  overlay?: HTMLElement
}

export interface OfficeHandle {
  setSnapshot(snapshot: Snapshot): void
  setRoom(room: Room | 'all'): void
  zoomIn(): void
  zoomOut(): void
  resetView(): void
  resize(): void
  dispose(): void
}

interface AgentVisual {
  room: Room
  seat: number
  homeX: number
  homeZ: number
  isOrchestrator: boolean
  color: string
  skinHex: string
  hairHex: string
  status: AgentStatus
  taskBlocked: boolean
  title: string
  group: THREE.Group
  body: THREE.Group
  headGroup: THREE.Group
  legLeft: THREE.Group
  legRight: THREE.Group
  armLeft: THREE.Group
  armRight: THREE.Group
  elbowLeft: THREE.Group
  elbowRight: THREE.Group
  paper: THREE.Mesh
  mug: THREE.Mesh
  pin: THREE.Mesh
  headset: THREE.Group
  sleepBubble: THREE.Group
  shirt: THREE.MeshLambertMaterial
  skin: THREE.MeshLambertMaterial
  hair: THREE.MeshLambertMaterial
  pants: THREE.MeshLambertMaterial
  label: HTMLButtonElement
  labelWhat: HTMLSpanElement
  labelAlert: HTMLSpanElement
  labelWidth: number
  labelHeight: number
  labelSuppressed: boolean
  phase: number
}

interface DeskVisual {
  group: THREE.Group
  chair: THREE.Mesh
  screenMat: THREE.MeshBasicMaterial
  topMat: THREE.MeshLambertMaterial
  lampMat: THREE.MeshBasicMaterial
  steam: THREE.Mesh
  steamMat: THREE.MeshBasicMaterial
  baseScreenColor: string
}

const LABEL_HEIGHT = 2.2

const SKIN = ['#f2c8a7', '#dca27d', '#c78964', '#eab998', '#ba7b57', '#f0c19d']
const HAIR = ['#2b1d16', '#1f1833', '#5a3825', '#7a4a2a', '#241a38', '#3a2a20']
const OFFLINE_TINT = new THREE.Color('#958da3')
const PANTS_ONLINE = '#332945'

function phaseFor(id: string): number {
  let hash = 0
  for (let index = 0; index < id.length; index++) hash = (hash * 31 + id.charCodeAt(index)) % 997
  return (hash / 997) * Math.PI * 2
}

function activityFor(view: DeskView): string {
  if (view.status === 'offline') return 'Offline'
  if (view.status === 'blocked') return 'Terhambat'
  switch (view.status) {
    case 'working':
      return 'Kerja'
    case 'reviewing':
      return 'Review'
    case 'idle':
      return 'Santai'
  }
}

function screenColorFor(status: AgentStatus, blocked: boolean): string {
  if (status === 'offline') return '#231f33'
  if (status === 'blocked' || blocked) return '#ff6e4a'
  switch (status) {
    case 'working':
      return '#5ee2a8'
    case 'reviewing':
      return '#72c8ff'
    case 'idle':
      return '#ffd26a'
  }
}

function mutedColor(hex: string): THREE.Color {
  return new THREE.Color(hex).lerp(OFFLINE_TINT, 0.55)
}

function buildChairGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = []
  const add = (x: number, y: number, z: number, width: number, height: number, depth: number): void => {
    const part = new THREE.BoxGeometry(width, height, depth)
    part.translate(x, y, z)
    parts.push(part)
  }
  add(0, 0.03, 0, 0.48, 0.05, 0.48)
  add(0, 0.24, 0, 0.07, 0.42, 0.07)
  add(0, 0.47, 0, 0.54, 0.08, 0.52)
  add(0, 0.66, 0.29, 0.48, 0.32, 0.07)

  const merged = mergeGeometries(parts)
  for (const part of parts) part.dispose()
  if (!merged) throw new Error('Failed to merge chair geometry')
  return merged
}

export function createOffice(canvas: HTMLCanvasElement, options: OfficeOptions): OfficeHandle {
  const { mobile, reducedMotion = false, overlay } = options

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: !mobile,
    alpha: true,
    powerPreference: mobile ? 'low-power' : 'high-performance',
  })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, mobile ? 1.5 : 2))
  renderer.shadowMap.enabled = false

  const scene = new THREE.Scene()
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200)

  scene.add(new THREE.HemisphereLight('#fff8ed', '#9f856d', 1.45))
  const sun = new THREE.DirectionalLight('#ffedd1', 1.55)
  sun.position.set(14, 24, 16)
  scene.add(sun)
  scene.add(new THREE.AmbientLight('#ffffff', 0.3))

  const unitBox = new THREE.BoxGeometry(1, 1, 1)
  const rugGeometry = new THREE.PlaneGeometry(1, 1)
  const potGeometry = new THREE.CylinderGeometry(0.24, 0.18, 0.4, 10)
  const leafGeometry = new THREE.IcosahedronGeometry(0.38, 1)
  const treeLeafGeometry = new THREE.IcosahedronGeometry(1, 1)
  const trunkGeometry = new THREE.CylinderGeometry(0.14, 0.2, 1.35, 8)
  const headGeometry = new THREE.SphereGeometry(0.23, 18, 14)
  const hairGeometry = new THREE.SphereGeometry(0.245, 16, 12, 0, Math.PI * 2, 0, Math.PI / 1.72)
  const eyeGeometry = new THREE.SphereGeometry(0.024, 8, 6)
  const torsoGeometry = new THREE.CapsuleGeometry(0.21, 0.28, 4, 10)
  const upperArmGeometry = new THREE.CapsuleGeometry(0.058, 0.14, 4, 8)
  const forearmGeometry = new THREE.CapsuleGeometry(0.052, 0.14, 4, 8)
  const legGeometry = new THREE.CapsuleGeometry(0.072, 0.24, 4, 8)
  const cupGeometry = new THREE.CylinderGeometry(0.055, 0.045, 0.11, 10)
  const steamGeometry = new THREE.SphereGeometry(0.045, 8, 6)
  const shrubGeometry = new THREE.DodecahedronGeometry(0.34, 1)
  const rockGeometry = new THREE.DodecahedronGeometry(0.24, 0)
  const lampShadeGeometry = new THREE.ConeGeometry(0.11, 0.12, 10)
  const bottleGeometry = new THREE.CylinderGeometry(0.17, 0.15, 0.34, 12)
  const clockFaceGeometry = new THREE.CylinderGeometry(0.18, 0.18, 0.03, 20)
  const clockRimGeometry = new THREE.CylinderGeometry(0.21, 0.21, 0.04, 20)
  const handGeometry = new THREE.SphereGeometry(0.055, 8, 6)
  const noseGeometry = new THREE.SphereGeometry(0.045, 8, 6)
  const bunGeometry = new THREE.SphereGeometry(0.1, 10, 8)
  const neckGeometry = new THREE.CylinderGeometry(0.075, 0.085, 0.1, 10)
  const headsetBandGeometry = new THREE.TorusGeometry(0.235, 0.012, 6, 18, Math.PI)
  const headsetCupGeometry = new THREE.CylinderGeometry(0.05, 0.05, 0.04, 10)
  const glassesGeometry = new THREE.TorusGeometry(0.055, 0.009, 5, 12)
  const shadowGeometry = new THREE.CircleGeometry(0.84, 20)
  const agentShadowGeometry = new THREE.CircleGeometry(0.34, 16)
  const treeShadowGeometry = new THREE.CircleGeometry(0.95, 18)
  const chairGeometry = buildChairGeometry()
  const hitMaterial = new THREE.MeshBasicMaterial({ visible: false })
  const contactShadowMat = new THREE.MeshBasicMaterial({
    color: '#2a1d17',
    transparent: true,
    opacity: 0.13,
    depthWrite: false,
  })

  const lambertCache = new Map<string, THREE.MeshLambertMaterial>()
  const basicCache = new Map<string, THREE.MeshBasicMaterial>()
  const textures: THREE.Texture[] = []

  function lambert(color: string): THREE.MeshLambertMaterial {
    let material = lambertCache.get(color)
    if (!material) {
      material = new THREE.MeshLambertMaterial({ color })
      lambertCache.set(color, material)
    }
    return material
  }

  function basic(color: string): THREE.MeshBasicMaterial {
    let material = basicCache.get(color)
    if (!material) {
      material = new THREE.MeshBasicMaterial({ color })
      basicCache.set(color, material)
    }
    return material
  }

  function makeWoodTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas')
    c.width = 256
    c.height = 256
    const ctx = c.getContext('2d')
    if (ctx) {
      ctx.fillStyle = '#e5c69e'
      ctx.fillRect(0, 0, 256, 256)
      for (let row = 0; row < 8; row++) {
        ctx.fillStyle = row % 2 === 0 ? '#dec096' : '#ebd0ab'
        ctx.fillRect(0, row * 32, 256, 30)
        ctx.fillStyle = 'rgba(130, 88, 52, 0.16)'
        ctx.fillRect(0, row * 32 + 30, 256, 2)
        for (let grain = 0; grain < 3; grain++) {
          ctx.fillStyle = `rgba(130, 88, 52, ${0.04 + grain * 0.01})`
          ctx.fillRect((row * 67 + grain * 83) % 256, row * 32 + 8 + grain * 6, 84, 1)
        }
      }
    }
    const texture = new THREE.CanvasTexture(c)
    texture.wrapS = THREE.RepeatWrapping
    texture.wrapT = THREE.RepeatWrapping
    texture.repeat.set(Math.max(6, Math.round(ROOMS.length * 2.7)), 3.5)
    texture.colorSpace = THREE.SRGBColorSpace
    textures.push(texture)
    return texture
  }

  function makeSignTexture(text: string, bg: string, fg: string): THREE.CanvasTexture {
    const c = document.createElement('canvas')
    c.width = 512
    c.height = 128
    const ctx = c.getContext('2d')
    if (ctx) {
      ctx.fillStyle = bg
      ctx.fillRect(0, 0, 512, 128)
      ctx.fillStyle = fg
      ctx.font = '800 54px "Plus Jakarta Sans", system-ui, sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(text.toUpperCase(), 256, 66)
    }
    const texture = new THREE.CanvasTexture(c)
    texture.colorSpace = THREE.SRGBColorSpace
    textures.push(texture)
    return texture
  }

  function makeZzzTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas')
    c.width = 128
    c.height = 128
    const ctx = c.getContext('2d')
    if (ctx) {
      ctx.clearRect(0, 0, 128, 128)
      ctx.fillStyle = '#8fa3c8'
      ctx.font = '700 44px "Plus Jakarta Sans", system-ui, sans-serif'
      ctx.fillText('z', 34, 54)
      ctx.font = '700 58px "Plus Jakarta Sans", system-ui, sans-serif'
      ctx.fillText('z', 58, 96)
    }
    const texture = new THREE.CanvasTexture(c)
    texture.colorSpace = THREE.SRGBColorSpace
    textures.push(texture)
    return texture
  }

  const woodTexture = makeWoodTexture()
  const zzzMaterial = new THREE.SpriteMaterial({
    map: makeZzzTexture(),
    transparent: true,
    depthWrite: false,
  })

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

  function cylinder(
    parent: THREE.Object3D,
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    x: number,
    y: number,
    z: number,
    scale = 1,
  ): THREE.Mesh {
    const mesh = new THREE.Mesh(geometry, material)
    mesh.position.set(x, y, z)
    mesh.scale.setScalar(scale)
    parent.add(mesh)
    return mesh
  }

  const totalWidth = totalOfficeWidth()
  const plinthWidth = totalWidth + 7.4
  const baseWidth = totalWidth + 2.8
  const wallWidth = totalWidth + 2.5
  const floorWidth = totalWidth + 2.0
  const sideX = totalWidth / 2 + 1.15
  const boardId = boardRoomId()
  const boardRoom = ROOMS.find((room) => room.id === boardId) ?? ROOMS[0]
  const swayingLeaves: { mesh: THREE.Mesh; phase: number; baseY: number }[] = []

  // Tidy diorama courtyard plinth floating over the studio cream backdrop.
  boxWith(scene, lambert('#3d3254'), 0, -0.68, 0.25, plinthWidth, 0.72, 15.4)
  boxWith(scene, lambert('#6f533e'), 0, -0.28, 0.25, plinthWidth - 0.4, 0.14, 15.0)
  boxWith(scene, lambert('#8ec26d'), 0, -0.17, 0.25, plinthWidth - 0.8, 0.12, 14.6)

  // Entrance forecourt: a two-tier stone dais carrying the orchestrator's command post.
  const hqZ = 6.05
  boxWith(scene, lambert('#d9c6a8'), 0, -0.055, hqZ, 6.4, 0.11, 2.8)
  boxWith(scene, lambert('#efe6d6'), 0, 0.005, hqZ, 5.8, 0.11, 2.4)
  for (const [x, z, width, depth] of [
    [0, hqZ - 1.08, 5.4, 0.03],
    [0, hqZ + 1.08, 5.4, 0.03],
    [-2.68, hqZ, 0.03, 2.16],
    [2.68, hqZ, 0.03, 2.16],
  ] as const) {
    boxWith(scene, lambert('#e8c47c'), x, 0.062, z, width, 0.012, depth)
  }
  boxWith(scene, lambert('#e6d5bc'), 0, -0.08, hqZ + 1.62, 2.6, 0.06, 0.44)

  // Brand inlay on the plaza floor, read from the courtyard side.
  const plazaMark = new THREE.Mesh(
    new THREE.PlaneGeometry(2.0, 0.5),
    new THREE.MeshBasicMaterial({ map: makeSignTexture('MARKAS', '#efe6d6', '#c8a45e') }),
  )
  plazaMark.rotation.x = -Math.PI / 2
  plazaMark.position.set(0, 0.063, 6.2)
  scene.add(plazaMark)

  // Command flag and flanking planters keep the dais symmetric.
  cylinder(scene, new THREE.CylinderGeometry(0.03, 0.04, 1.5, 8), lambert('#4d4066'), 3.0, 0.75, 6.9)
  boxWith(scene, lambert('#f2b134'), 3.32, 1.38, 6.9, 0.6, 0.36, 0.03)
  boxWith(scene, lambert('#2b2440'), 3.32, 1.38, 6.92, 0.16, 0.16, 0.02)
  for (const side of [-1, 1]) {
    const pot = new THREE.Mesh(potGeometry, lambert('#c46d45'))
    pot.position.set(side * 2.5, 0.24, 5.35)
    pot.scale.setScalar(0.9)
    scene.add(pot)
    const leaf = new THREE.Mesh(leafGeometry, lambert('#4d9a55'))
    leaf.position.set(side * 2.5, 0.71, 5.35)
    leaf.scale.set(0.9, 1.04, 0.9)
    scene.add(leaf)
    swayingLeaves.push({ mesh: leaf, phase: side * 1.9, baseY: leaf.position.y })
  }

  // Wooden outdoor bench on the left front lawn.
  boxWith(scene, lambert('#b88456'), -4.75, 0.2, 5.85, 1.5, 0.08, 0.46)
  boxWith(scene, lambert('#4d4066'), -5.3, -0.02, 5.85, 0.08, 0.4, 0.38)
  boxWith(scene, lambert('#4d4066'), -4.2, -0.02, 5.85, 0.08, 0.4, 0.38)

  // Building base, warm wood floor, and crisp architectural walls.
  boxWith(scene, lambert('#a6784f'), 0, -0.06, 0, baseWidth, 0.22, 9.5)
  boxWith(scene, lambert('#efe2ce'), 0, 0.02, 0, totalWidth + 2.2, 0.08, 9.0)

  const woodFloor = new THREE.Mesh(
    new THREE.PlaneGeometry(floorWidth, 8.9),
    new THREE.MeshLambertMaterial({ map: woodTexture }),
  )
  woodFloor.rotation.x = -Math.PI / 2
  woodFloor.position.set(0, 0.065, 0)
  scene.add(woodFloor)

  // Back & side walls with warm wood baseboard + top cap.
  boxWith(scene, lambert('#fbf6ef'), 0, 1.72, -4.64, wallWidth, 3.35, 0.26)
  boxWith(scene, lambert('#c99d70'), 0, 0.14, -4.49, totalWidth + 2.2, 0.18, 0.06)
  boxWith(scene, lambert('#e6d5be'), 0, 3.43, -4.64, wallWidth + 0.2, 0.12, 0.34)

  boxWith(scene, lambert('#f3eadc'), -sideX, 1.72, 0, 0.26, 3.35, 9.35)
  boxWith(scene, lambert('#e6d5be'), -sideX, 3.43, 0, 0.34, 0.12, 9.5)
  boxWith(scene, lambert('#f3eadc'), sideX, 1.72, 0, 0.26, 3.35, 9.35)
  boxWith(scene, lambert('#e6d5be'), sideX, 3.43, 0, 0.34, 0.12, 9.5)

  // Subtle front curb so floor edges feel finished without blocking view.
  boxWith(scene, lambert('#decab0'), 0, 0.09, 4.52, wallWidth - 0.1, 0.16, 0.14)

  function addWindow(x: number, y: number, z: number, width: number, height: number): void {
    boxWith(scene, lambert('#352e4a'), x, y, z, width + 0.16, height + 0.16, 0.07)
    boxWith(scene, basic('#bfe4f5'), x, y, z + 0.04, width, height, 0.03)
    boxWith(scene, lambert('#fbf6ef'), x, y, z + 0.07, 0.05, height, 0.03)
    boxWith(scene, lambert('#fbf6ef'), x, y + height * 0.18, z + 0.07, width, 0.05, 0.03)
    boxWith(scene, lambert('#d7c2a5'), x, y - height / 2 - 0.12, z + 0.04, width + 0.28, 0.08, 0.16)
  }

  // Back windows for every room; the board room gets narrow windows beside the Mission Board.
  for (const room of ROOMS) {
    if (room.id === boardId) {
      addWindow(room.x - 2.9, 1.95, -4.49, 1.2, 1.25)
      addWindow(room.x + 2.9, 1.95, -4.49, 1.2, 1.25)
    } else {
      addWindow(room.x - 2.0, 1.95, -4.49, 1.55, 1.25)
      addWindow(room.x + 2.0, 1.95, -4.49, 1.55, 1.25)
    }
  }

  // Side windows on both outer walls so the office reads as glass from every side.
  for (const side of [-1, 1]) {
    for (const z of [-2.0, 1.6]) {
      const x = side * (sideX - 0.15)
      boxWith(scene, lambert('#352e4a'), x, 1.95, z, 0.07, 1.2, 1.5)
      boxWith(scene, basic('#bfe4f5'), x - side * 0.04, 1.95, z, 0.03, 1.06, 1.36)
    }
  }

  // Room name plaques on the back wall.
  for (const room of ROOMS) {
    const tex = makeSignTexture(room.label, room.rug, '#fffaf3')
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(1.9, 0.44),
      new THREE.MeshBasicMaterial({ map: tex }),
    )
    sign.position.set(room.x, 3.02, -4.49)
    scene.add(sign)
  }

  // Mission Board centered on the board room's back wall.
  boxWith(scene, lambert('#2b2440'), boardRoom.x, 1.88, -4.48, 3.25, 1.58, 0.09)
  boxWith(scene, lambert('#faf4e8'), boardRoom.x, 1.88, -4.42, 3.04, 1.38, 0.04)
  const noteColors = ['#e4572e', '#f2b134', '#2a9d8f', '#3a86ff', '#ff5d8f', '#f2b134', '#72c8ff', '#e4572e']
  for (let i = 0; i < 8; i++) {
    const note = boxWith(
      scene,
      lambert(noteColors[i % noteColors.length]),
      boardRoom.x - 1.05 + (i % 4) * 0.7,
      2.18 - Math.floor(i / 4) * 0.56,
      -4.38,
      0.46,
      0.38,
      0.02,
    )
    note.rotation.z = (((i * 23) % 7) - 3) * 0.025
  }

  function addPlant(parent: THREE.Object3D, x: number, z: number, scale = 1): void {
    const pot = new THREE.Mesh(potGeometry, lambert('#c46d45'))
    pot.position.set(x, 0.2 * scale + 0.06, z)
    pot.scale.setScalar(scale)
    parent.add(pot)

    const leafA = new THREE.Mesh(leafGeometry, lambert('#448e4d'))
    leafA.position.set(x, 0.72 * scale + 0.06, z)
    leafA.scale.set(scale, scale * 1.15, scale)
    parent.add(leafA)
    swayingLeaves.push({ mesh: leafA, phase: x * 0.7 + z, baseY: leafA.position.y })

    const leafB = new THREE.Mesh(leafGeometry, lambert('#5cae60'))
    leafB.position.set(x + 0.14 * scale, 0.62 * scale + 0.06, z + 0.1 * scale)
    leafB.scale.setScalar(0.68 * scale)
    parent.add(leafB)
  }

  function addTree(x: number, z: number, scale = 1, tint = '#4d934c', rotation = 0): void {
    const shadow = new THREE.Mesh(treeShadowGeometry, contactShadowMat)
    shadow.rotation.x = -Math.PI / 2
    shadow.position.set(x, -0.1, z)
    shadow.scale.setScalar(scale)
    scene.add(shadow)

    const trunk = new THREE.Mesh(trunkGeometry, lambert('#7d5539'))
    trunk.position.set(x, 0.52 * scale - 0.08, z)
    trunk.scale.setScalar(scale)
    scene.add(trunk)

    const crownA = new THREE.Mesh(treeLeafGeometry, lambert(tint))
    crownA.position.set(x, 1.65 * scale, z)
    crownA.scale.setScalar(1.04 * scale)
    crownA.rotation.y = rotation
    scene.add(crownA)
    swayingLeaves.push({ mesh: crownA, phase: x + z * 0.5, baseY: crownA.position.y })

    const crownB = new THREE.Mesh(treeLeafGeometry, lambert('#66ad5b'))
    crownB.position.set(x + Math.cos(rotation) * 0.42 * scale, 1.38 * scale, z + Math.sin(rotation) * 0.42 * scale)
    crownB.scale.setScalar(0.7 * scale)
    scene.add(crownB)
  }

  for (const prop of generateCourtyardProps(totalWidth, 42)) {
    if (prop.kind === 'tree') {
      addTree(prop.x, prop.z, prop.scale, prop.tint, prop.rotation)
    } else if (prop.kind === 'shrub') {
      const shrub = new THREE.Mesh(shrubGeometry, lambert(prop.tint))
      shrub.position.set(prop.x, 0.12 * prop.scale, prop.z)
      shrub.scale.set(prop.scale * 1.15, prop.scale * 0.85, prop.scale)
      shrub.rotation.y = prop.rotation
      scene.add(shrub)
    } else if (prop.kind === 'rock') {
      const rock = new THREE.Mesh(rockGeometry, lambert(prop.tint))
      rock.position.set(prop.x, 0.02 * prop.scale, prop.z)
      rock.scale.set(prop.scale * 1.2, prop.scale * 0.72, prop.scale)
      rock.rotation.set(0.2, prop.rotation, 0.15)
      scene.add(rock)
    } else if (prop.kind === 'lamp') {
      boxWith(scene, lambert('#2e2642'), prop.x, 0.25, prop.z, 0.1, 0.65, 0.1)
      boxWith(scene, basic(prop.tint), prop.x, 0.62, prop.z, 0.16, 0.14, 0.16)
    }
  }

  function addCabinet(parent: THREE.Object3D, x: number, z: number, accent: string): void {
    boxWith(parent, lambert('#a6754d'), x, 0.58, z, 1.48, 1.04, 0.48)
    boxWith(parent, lambert('#7d5233'), x, 1.12, z, 1.54, 0.06, 0.54)
    boxWith(parent, lambert(accent), x - 0.4, 0.88, z + 0.25, 0.16, 0.34, 0.02)
    boxWith(parent, lambert('#f2b134'), x - 0.13, 0.76, z + 0.25, 0.18, 0.18, 0.02)
    boxWith(parent, lambert('#3a86ff'), x + 0.18, 0.86, z + 0.25, 0.15, 0.28, 0.02)
  }

  function addWallArt(parent: THREE.Object3D, x: number, z: number, accent: string): void {
    boxWith(parent, lambert('#352e4a'), x, 1.98, z, 1.1, 0.84, 0.05)
    boxWith(parent, lambert('#fbf6ef'), x, 1.98, z + 0.03, 0.94, 0.68, 0.02)
    boxWith(parent, lambert(accent), x - 0.18, 1.92, z + 0.05, 0.32, 0.4, 0.01)
    boxWith(parent, lambert('#f2b134'), x + 0.22, 2.06, z + 0.05, 0.22, 0.22, 0.01)
  }

  function addLounge(parent: THREE.Object3D, x: number, z: number, accent = '#e4572e'): void {
    // Sofa faces the camera, so the seat cushions and the idle agent stay visible.
    boxWith(parent, lambert('#3f3557'), x, 0.26, z, 2.05, 0.36, 0.78)
    boxWith(parent, lambert('#2e2642'), x, 0.6, z - 0.33, 2.05, 0.56, 0.14)
    boxWith(parent, lambert(accent), x - 0.55, 0.44, z + 0.02, 0.82, 0.14, 0.6)
    boxWith(parent, lambert('#f2b134'), x + 0.55, 0.44, z + 0.02, 0.82, 0.14, 0.6)
    boxWith(parent, lambert(accent), x - 0.55, 0.62, z - 0.27, 0.76, 0.34, 0.12)
    boxWith(parent, lambert('#f2b134'), x + 0.55, 0.62, z - 0.27, 0.76, 0.34, 0.12)
    boxWith(parent, lambert('#2e2642'), x - 1.04, 0.44, z, 0.12, 0.46, 0.74)
    boxWith(parent, lambert('#2e2642'), x + 1.04, 0.44, z, 0.12, 0.46, 0.74)
    for (const side of [-1, 1]) {
      boxWith(parent, lambert('#5a4a35'), x + side * 0.82, 0.05, z, 0.1, 0.1, 0.1)
    }
  }

  function addSideTable(parent: THREE.Object3D, x: number, z: number, accent: string): void {
    boxWith(parent, lambert('#b88456'), x, 0.31, z, 0.58, 0.07, 0.58)
    boxWith(parent, lambert('#7d5539'), x, 0.15, z, 0.08, 0.3, 0.08)
    boxWith(parent, lambert('#5a4a35'), x, 0.03, z, 0.34, 0.05, 0.34)
    cylinder(parent, cupGeometry, lambert(accent), x + 0.12, 0.4, z + 0.08)
    boxWith(parent, lambert('#2b253d'), x - 0.14, 0.47, z - 0.1, 0.05, 0.28, 0.05)
    boxWith(parent, basic('#ffe89e'), x - 0.14, 0.62, z - 0.1, 0.15, 0.11, 0.15)
  }

  function addWaterCooler(parent: THREE.Object3D, x: number, z: number): void {
    boxWith(parent, lambert('#e9eef3'), x, 0.42, z, 0.44, 0.84, 0.42)
    boxWith(parent, lambert('#c6d2dc'), x, 0.05, z, 0.38, 0.1, 0.36)
    cylinder(parent, bottleGeometry, basic('#8fd0e8'), x, 1.0, z)
    boxWith(parent, basic('#5db7d8'), x, 0.62, z - 0.22, 0.08, 0.06, 0.02)
    boxWith(parent, lambert('#d9e1ec'), x, 0.32, z - 0.23, 0.24, 0.04, 0.12)
  }

  function addWallClock(parent: THREE.Object3D, x: number, z: number): void {
    const rim = new THREE.Mesh(clockRimGeometry, lambert('#352e4a'))
    rim.rotation.x = Math.PI / 2
    rim.position.set(x, 2.62, z)
    parent.add(rim)
    const face = new THREE.Mesh(clockFaceGeometry, basic('#faf4e8'))
    face.rotation.x = Math.PI / 2
    face.position.set(x, 2.62, z + 0.02)
    parent.add(face)
    boxWith(parent, lambert('#352e4a'), x, 2.67, z + 0.05, 0.012, 0.1, 0.012)
    boxWith(parent, lambert('#e4572e'), x + 0.05, 2.62, z + 0.05, 0.08, 0.012, 0.012)
  }

  function addCabinetPlant(parent: THREE.Object3D, x: number, z: number, scale = 0.55): void {
    const pot = new THREE.Mesh(potGeometry, lambert('#c46d45'))
    pot.position.set(x, 1.15 + 0.2 * scale, z)
    pot.scale.setScalar(scale)
    parent.add(pot)
    const leaf = new THREE.Mesh(leafGeometry, lambert('#4d9a55'))
    leaf.position.set(x, 1.15 + 0.7 * scale, z)
    leaf.scale.setScalar(scale)
    parent.add(leaf)
  }

  function addChair(parent: THREE.Object3D, x: number, z: number, color = '#39314f'): THREE.Mesh {
    const chair = new THREE.Mesh(chairGeometry, lambert(color))
    chair.position.set(x, 0.06, z)
    parent.add(chair)
    return chair
  }

  function createDesk(
    parent: THREE.Object3D,
    x: number,
    z: number,
    status: AgentStatus,
    taskBlocked: boolean,
  ): DeskVisual {
    const group = new THREE.Group()

    const shadow = new THREE.Mesh(shadowGeometry, contactShadowMat)
    shadow.rotation.x = -Math.PI / 2
    shadow.position.set(x, 0.086, z + 0.3)
    group.add(shadow)

    const topMat = new THREE.MeshLambertMaterial({ color: '#c89668' })
    boxWith(group, topMat, x, 0.78, z, DESK_WIDTH, 0.08, 0.74)
    boxWith(group, lambert('#4d4066'), x - 0.43, 0.4, z, 0.07, 0.72, 0.62)
    boxWith(group, lambert('#4d4066'), x + 0.43, 0.4, z, 0.07, 0.72, 0.62)
    boxWith(group, lambert('#665682'), x, 0.44, z - 0.3, 0.8, 0.56, 0.04)

    boxWith(group, lambert('#2b253d'), x - 0.04, 0.84, z - 0.24, 0.28, 0.04, 0.18)
    boxWith(group, lambert('#2b253d'), x - 0.04, 0.96, z - 0.24, 0.07, 0.22, 0.07)
    boxWith(group, lambert('#272138'), x - 0.04, 1.24, z - 0.22, 0.68, 0.42, 0.05)

    const baseScreenColor = screenColorFor(status, taskBlocked)
    const screenMat = new THREE.MeshBasicMaterial({ color: baseScreenColor })
    boxWith(group, screenMat, x - 0.04, 1.24, z - 0.19, 0.58, 0.32, 0.015)

    boxWith(group, lambert('#f2e8da'), x - 0.06, 0.83, z + 0.04, 0.36, 0.025, 0.16)
    boxWith(group, lambert('#3a3150'), x + 0.12, 0.825, z + 0.08, 0.36, 0.025, 0.14)
    boxWith(group, lambert('#3a3150'), x - 0.34, 0.825, z + 0.08, 0.06, 0.03, 0.1)
    cylinder(group, cupGeometry, lambert('#fffaf3'), x + 0.42, 0.875, z + 0.08)

    const steamMat = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.45 })
    const steam = new THREE.Mesh(steamGeometry, steamMat)
    steam.position.set(x + 0.42, 0.98, z + 0.08)
    steam.visible = status === 'working' || status === 'idle'
    group.add(steam)

    boxWith(group, lambert('#2b253d'), x - 0.42, 0.92, z - 0.14, 0.04, 0.24, 0.04)
    const lampMat = new THREE.MeshBasicMaterial({ color: status === 'offline' ? '#49415e' : '#ffe89e' })
    const shade = new THREE.Mesh(lampShadeGeometry, lampMat)
    shade.position.set(x - 0.4, 1.06, z - 0.12)
    shade.rotation.z = -0.35
    group.add(shade)

    const chair = addChair(group, x, z + CHAIR_Z)
    parent.add(group)
    return { group, chair, screenMat, topMat, lampMat, steam, steamMat, baseScreenColor }
  }

  const roomGroups = new Map<Room, THREE.Group>()
  const desks = new Map<string, DeskVisual>()

  for (const room of ROOMS) {
    const group = new THREE.Group()
    roomGroups.set(room.id, group)
    scene.add(group)

    boxWith(group, lambert('#e6d5bc'), room.x, 0.068, 0.25, room.width * 0.78, 0.01, ROOM_DEPTH * 0.68)
    const rug = new THREE.Mesh(rugGeometry, lambert(room.rug))
    rug.rotation.x = -Math.PI / 2
    rug.scale.set(room.width * 0.72, ROOM_DEPTH * 0.62, 1)
    rug.position.set(room.x, 0.075, 0.25)
    group.add(rug)

    const frontZ = 3.35
    if (room.theme === 'lounge') {
      addWallArt(group, room.x, -4.49, room.rug)
      addCabinet(group, room.x + 2.55, -4.02, room.rug)
      addLounge(group, room.x - 1.7, frontZ, room.rug)
      addSideTable(group, room.x - 0.35, frontZ + 0.05, room.rug)
      addWaterCooler(group, room.x + 3.25, frontZ + 0.1)
      addPlant(group, room.x - 3.35, frontZ + 0.25, 0.85)
      addPlant(group, room.x - 3.3, -3.95, 0.8)
    } else if (room.theme === 'board') {
      addCabinet(group, room.x + 2.55, -4.02, room.rug)
      addLounge(group, room.x - 1.7, frontZ, room.rug)
      addSideTable(group, room.x - 0.35, frontZ + 0.05, room.rug)
      addWaterCooler(group, room.x - 3.25, frontZ + 0.1)
      addPlant(group, room.x - 3.3, -3.95, 0.8)
    } else if (room.theme === 'espresso') {
      addWallArt(group, room.x, -4.49, room.rug)
      addCabinet(group, room.x - 2.55, -4.02, room.rug)
      boxWith(group, lambert('#f2e6d5'), room.x + 2.0, 0.48, frontZ, 1.65, 0.88, 0.66)
      boxWith(group, lambert('#c29164'), room.x + 2.0, 0.95, frontZ, 1.75, 0.07, 0.74)
      boxWith(group, lambert('#342d4a'), room.x + 1.6, 1.2, frontZ, 0.36, 0.44, 0.3)
      boxWith(group, basic('#f2b134'), room.x + 1.6, 1.35, frontZ - 0.16, 0.24, 0.1, 0.015)
      boxWith(group, lambert('#e9eef3'), room.x + 2.4, 1.13, frontZ, 0.34, 0.34, 0.28)
      cylinder(group, cupGeometry, lambert('#fffaf3'), room.x + 2.35, 1.02, frontZ + 0.2, 1.2)
      addWaterCooler(group, room.x + 3.25, frontZ + 0.1)
      addPlant(group, room.x + 3.3, -3.95, 0.8)
      addCabinetPlant(group, room.x - 2.55, -4.02)
    } else {
      // Research lab theme: whiteboard, data rack, and prototype bench.
      addWallArt(group, room.x, -4.49, room.rug)
      addCabinet(group, room.x - 2.55, -4.02, room.rug)
      addCabinetPlant(group, room.x - 2.55, -4.02)
      boxWith(group, lambert('#272138'), room.x + 3.35, 0.95, -3.98, 0.78, 1.75, 0.56)
      boxWith(group, basic('#5ee2a8'), room.x + 3.15, 1.45, -3.69, 0.12, 0.06, 0.02)
      boxWith(group, basic('#3a86ff'), room.x + 3.38, 1.45, -3.69, 0.18, 0.06, 0.02)
      boxWith(group, basic('#72c8ff'), room.x + 3.26, 1.15, -3.69, 0.32, 0.05, 0.02)
      boxWith(group, lambert('#d9e1ec'), room.x + 1.95, 0.45, frontZ, 1.7, 0.82, 0.68)
      boxWith(group, lambert('#342d4a'), room.x + 1.95, 0.89, frontZ, 1.78, 0.07, 0.74)
      boxWith(group, basic('#72c8ff'), room.x + 1.95, 1.18, frontZ - 0.14, 0.78, 0.42, 0.04)
      addWaterCooler(group, room.x - 3.25, frontZ + 0.1)
    }

    if (room.id !== boardId) addWallClock(group, room.x, -4.44)
  }

  // Back partitions keep the desk rows separated; the front lobby stays open
  // so the orchestrator and walking agents can move between divisions.
  for (const x of roomDividerPositions()) {
    boxWith(scene, lambert('#f4ebdf'), x, 0.72, -3.05, 0.16, 1.32, 2.75)
    boxWith(scene, lambert('#c99d70'), x, 1.4, -3.05, 0.22, 0.07, 2.83)
  }

  // Direksi executive nook in the open front lobby. The boss works at his desk
  // facing into the office, the same orientation as every other agent.
  const bossDeskZ = ORCHESTRATOR_DESK.z
  // Gold floor inlay marks the zone between the two division rugs.
  boxWith(scene, lambert('#e8c47c'), 0, 0.0705, 2.35, 2.2, 0.012, 0.025)
  boxWith(scene, lambert('#e8c47c'), 0, 0.0705, 4.15, 2.2, 0.012, 0.025)
  boxWith(scene, lambert('#e8c47c'), -1.1, 0.0705, 3.25, 0.025, 0.012, 1.8)
  boxWith(scene, lambert('#e8c47c'), 1.1, 0.0705, 3.25, 0.025, 0.012, 1.8)

  // Executive desk: ink top, wood base, gold trim, finished panel facing the office.
  boxWith(scene, lambert('#7a5230'), 0, 0.5, bossDeskZ - 0.42, 2.6, 0.8, 0.08)
  boxWith(scene, lambert('#8a5d38'), 0, 0.9, bossDeskZ, 2.8, 0.08, 0.95)
  boxWith(scene, lambert('#2b2440'), 0, 0.945, bossDeskZ, 2.5, 0.015, 0.76)
  boxWith(scene, lambert('#f2b134'), 0, 0.88, bossDeskZ - 0.462, 2.6, 0.025, 0.02)
  for (const side of [-1, 1]) {
    boxWith(scene, lambert('#6b4528'), side * 1.28, 0.46, bossDeskZ, 0.12, 0.8, 0.82)
    addPlant(scene, side * 2.5, 4.05, 0.9)
  }

  // Desk dressing: nameplate toward the courtyard, hologram, mug, papers, lamp.
  boxWith(scene, lambert('#2b2440'), 0, 0.975, bossDeskZ + 0.33, 0.62, 0.04, 0.16)
  const plate = boxWith(scene, lambert('#2b2440'), 0, 1.045, bossDeskZ + 0.35, 0.6, 0.16, 0.03)
  plate.rotation.x = 0.12
  const nameplate = new THREE.Mesh(
    new THREE.PlaneGeometry(0.56, 0.14),
    new THREE.MeshBasicMaterial({ map: makeSignTexture('MARKAS', '#2b2440', '#f2b134') }),
  )
  nameplate.position.set(0, 1.045, bossDeskZ + 0.367)
  nameplate.rotation.x = 0.12
  scene.add(nameplate)

  const hqHoloMat = new THREE.MeshBasicMaterial({ color: '#72c8ff', transparent: true, opacity: 0.42 })
  cylinder(scene, new THREE.CylinderGeometry(0.16, 0.2, 0.05, 16), lambert('#4b3a2a'), -0.8, 0.978, bossDeskZ - 0.05)
  cylinder(scene, new THREE.CylinderGeometry(0.2, 0.26, 0.012, 20), hqHoloMat, -0.8, 1.008, bossDeskZ - 0.05)
  cylinder(scene, new THREE.CylinderGeometry(0.1, 0.2, 0.3, 14), hqHoloMat, -0.8, 1.17, bossDeskZ - 0.05)
  cylinder(scene, cupGeometry, lambert('#fffaf3'), 0.5, 1.008, bossDeskZ - 0.12)
  boxWith(scene, lambert('#fffaf3'), 0.15, 0.963, bossDeskZ + 0.05, 0.36, 0.02, 0.26)
  const paperTop = boxWith(scene, lambert('#f4ead8'), 0.2, 0.975, bossDeskZ + 0.07, 0.3, 0.02, 0.22)
  paperTop.rotation.y = -0.18
  boxWith(scene, lambert('#b98a3c'), -1.15, 1.06, bossDeskZ + 0.1, 0.05, 0.22, 0.05)
  const hqLamp = new THREE.Mesh(lampShadeGeometry, basic('#ffe89e'))
  hqLamp.position.set(-1.15, 1.2, bossDeskZ + 0.1)
  scene.add(hqLamp)

  const agentsRoot = new THREE.Group()
  scene.add(agentsRoot)

  const agentStates = new Map<string, AgentVisual>()
  let mode: Room | 'all' = 'all'
  let aspect = 1

  const controls = new OrbitControls(camera, canvas)
  controls.enableDamping = !reducedMotion
  controls.dampingFactor = 0.08
  controls.enableRotate = true
  controls.enableZoom = true
  controls.enablePan = true
  controls.screenSpacePanning = false
  controls.minZoom = MIN_ZOOM
  controls.maxZoom = MAX_ZOOM
  controls.minPolarAngle = Math.PI / 6
  controls.maxPolarAngle = Math.PI / 2.25
  controls.minAzimuthAngle = -Math.PI / 3
  controls.maxAzimuthAngle = Math.PI / 2.2
  controls.mouseButtons = {
    LEFT: THREE.MOUSE.PAN,
    MIDDLE: THREE.MOUSE.DOLLY,
    RIGHT: THREE.MOUSE.ROTATE,
  }
  controls.touches = {
    ONE: THREE.TOUCH.PAN,
    TWO: THREE.TOUCH.DOLLY_PAN,
  }

  let syncingControls = false
  controls.addEventListener('change', () => {
    if (syncingControls) return
    syncingControls = true
    const clampedTarget = clampPanTarget(controls.target.x, controls.target.y, controls.target.z)
    const dx = clampedTarget.x - controls.target.x
    const dy = clampedTarget.y - controls.target.y
    const dz = clampedTarget.z - controls.target.z
    if (dx !== 0 || dy !== 0 || dz !== 0) {
      controls.target.set(clampedTarget.x, clampedTarget.y, clampedTarget.z)
      camera.position.x += dx
      camera.position.y += dy
      camera.position.z += dz
    }
    const nextZoom = clampZoom(camera.zoom)
    if (nextZoom !== camera.zoom) {
      camera.zoom = nextZoom
      camera.updateProjectionMatrix()
    }
    syncingControls = false
    if (document.visibilityState !== 'hidden') {
      renderer.render(scene, camera)
      updateLabels()
    }
  })

  function refreshVisibility(): void {
    for (const [id, group] of roomGroups) group.visible = mode === 'all' || mode === id
    for (const [key, desk] of desks) {
      const room = key.split(':')[0] as Room
      desk.group.visible = mode === 'all' || room === mode
    }
    for (const state of agentStates.values()) {
      state.group.visible = mode === 'all' || state.room === mode
      state.label.dataset.overview = mode === 'all' ? 'true' : 'false'
    }
  }

  function applyFrustum(resetPose = false): void {
    const preset = roomPreset(mode)
    const halfHeight = Math.max(preset.height / 2, preset.width / (2 * Math.max(aspect, 0.2)))
    const halfWidth = halfHeight * Math.max(aspect, 0.2)
    camera.left = -halfWidth
    camera.right = halfWidth
    camera.top = halfHeight
    camera.bottom = -halfHeight
    if (resetPose) {
      syncingControls = true
      const prevDamping = controls.enableDamping
      controls.enableDamping = false
      controls.target.set(preset.target.x, preset.target.y, preset.target.z)
      camera.position.set(
        preset.target.x + preset.offset.x,
        preset.target.y + preset.offset.y,
        preset.target.z + preset.offset.z,
      )
      camera.zoom = 1
      camera.lookAt(controls.target)
      controls.update()
      controls.enableDamping = prevDamping
      syncingControls = false
    }
    camera.updateProjectionMatrix()
  }

  function frame(resetPose = false): void {
    refreshVisibility()
    applyFrustum(resetPose)
    renderer.render(scene, camera)
    updateLabels()
  }

  function chairWorld(room: Room, seat: number): { x: number; z: number } {
    const position = seatPosition(room, seat)
    return { x: position.x, z: position.z + CHAIR_Z }
  }

  function createAgent(view: DeskView): AgentVisual {
    const group = new THREE.Group()
    group.userData.agentId = view.id
    group.scale.setScalar(view.isOrchestrator ? 1.22 : 1.16)

    const hitbox = new THREE.Mesh(unitBox, hitMaterial)
    hitbox.scale.set(1.7, 2.1, 0.95)
    hitbox.position.set(0, 1.0, -0.1)
    group.add(hitbox)

    const agentShadow = new THREE.Mesh(agentShadowGeometry, contactShadowMat)
    agentShadow.rotation.x = -Math.PI / 2
    agentShadow.position.y = 0.09
    group.add(agentShadow)

    const skinHex = SKIN[Math.floor(phaseFor(view.id) * SKIN.length) % SKIN.length]
    const hairHex = view.isOrchestrator
      ? '#b9b3c9'
      : HAIR[Math.floor(phaseFor(`${view.id}h`) * HAIR.length) % HAIR.length]
    const shirt = new THREE.MeshLambertMaterial({ color: view.color })
    const skin = new THREE.MeshLambertMaterial({ color: skinHex })
    const hair = new THREE.MeshLambertMaterial({ color: hairHex })
    const pants = new THREE.MeshLambertMaterial({ color: PANTS_ONLINE })

    const body = new THREE.Group()
    group.add(body)

    function addLeg(side: number): THREE.Group {
      const hip = new THREE.Group()
      hip.position.set(side * 0.11, 0.54, 0)
      const leg = new THREE.Mesh(legGeometry, pants)
      leg.position.set(0, -0.2, 0)
      hip.add(leg)
      const shoe = new THREE.Mesh(unitBox, lambert('#2a2338'))
      shoe.scale.set(0.16, 0.07, 0.24)
      shoe.position.set(0, -0.34, -0.05)
      hip.add(shoe)
      body.add(hip)
      return hip
    }

    const legLeft = addLeg(-1)
    const legRight = addLeg(1)

    const neck = new THREE.Mesh(neckGeometry, skin)
    neck.position.set(0, 1.24, 0)
    body.add(neck)

    const torso = new THREE.Mesh(torsoGeometry, shirt)
    torso.position.set(0, 0.92, 0)
    body.add(torso)

    const collar = boxWith(body, lambert('#fffaf3'), 0, 1.11, -0.02, 0.17, 0.04, 0.16)
    collar.rotation.y = 0.2

    const pin = new THREE.Mesh(unitBox, lambert('#f2b134'))
    pin.scale.set(0.09, 0.09, 0.03)
    pin.position.set(0.11, 1.03, -0.21)
    pin.visible = view.isOrchestrator
    body.add(pin)

    if (view.isOrchestrator) {
      // Dark lapels and a gold tie make the orchestrator readable at a glance.
      boxWith(body, lambert('#2b2440'), -0.09, 1.0, -0.19, 0.1, 0.26, 0.03)
      boxWith(body, lambert('#2b2440'), 0.09, 1.0, -0.19, 0.1, 0.26, 0.03)
      boxWith(body, lambert('#f2b134'), 0, 0.96, -0.205, 0.05, 0.18, 0.02)
    }

    const headGroup = new THREE.Group()
    headGroup.position.set(0, 1.44, -0.02)
    body.add(headGroup)

    const head = new THREE.Mesh(headGeometry, skin)
    headGroup.add(head)

    const nose = new THREE.Mesh(noseGeometry, skin)
    nose.position.set(0, -0.05, -0.225)
    headGroup.add(nose)

    const hairMesh = new THREE.Mesh(hairGeometry, hair)
    hairMesh.position.set(0, 0.03, 0.03)
    hairMesh.rotation.x = 0.35
    headGroup.add(hairMesh)

    // Deterministic hair variation: a bun for every third agent.
    const hairBun = new THREE.Mesh(bunGeometry, hair)
    hairBun.position.set(0.02, 0.12, 0.16)
    hairBun.visible = !view.isOrchestrator && Math.floor(phaseFor(`${view.id}b`) * 3) % 3 === 0
    headGroup.add(hairBun)

    const eyeMat = lambert('#221814')
    for (const side of [-1, 1]) {
      const eye = new THREE.Mesh(eyeGeometry, eyeMat)
      eye.position.set(side * 0.075, -0.02, -0.21)
      headGroup.add(eye)
      const brow = new THREE.Mesh(unitBox, lambert(hairHex))
      brow.scale.set(0.075, 0.018, 0.02)
      brow.position.set(side * 0.075, 0.055, -0.215)
      headGroup.add(brow)
    }

    if (view.isOrchestrator) {
      for (const side of [-1, 1]) {
        const lens = new THREE.Mesh(glassesGeometry, lambert('#2b253d'))
        lens.position.set(side * 0.075, -0.02, -0.235)
        headGroup.add(lens)
      }
      boxWith(headGroup, lambert('#2b253d'), 0, -0.015, -0.235, 0.04, 0.01, 0.01)
    }

    const headset = new THREE.Group()
    const band = new THREE.Mesh(headsetBandGeometry, lambert('#2b253d'))
    band.position.set(0, 0.01, 0)
    headset.add(band)
    for (const side of [-1, 1]) {
      const cup = new THREE.Mesh(headsetCupGeometry, lambert('#2b253d'))
      cup.position.set(side * 0.25, -0.03, 0)
      cup.rotation.z = Math.PI / 2
      headset.add(cup)
    }
    headset.visible = false
    headGroup.add(headset)

    const sleepBubble = new THREE.Group()
    const sleepSprite = new THREE.Sprite(zzzMaterial)
    sleepSprite.scale.set(0.46, 0.3, 1)
    sleepSprite.position.set(0, 0.08, 0)
    sleepBubble.add(sleepSprite)
    sleepBubble.position.set(0.3, 1.86, 0.02)
    sleepBubble.visible = false
    body.add(sleepBubble)

    function addArm(side: number): { shoulder: THREE.Group; elbow: THREE.Group } {
      const shoulder = new THREE.Group()
      shoulder.position.set(side * 0.25, 1.12, -0.01)
      const upper = new THREE.Mesh(upperArmGeometry, shirt)
      upper.position.set(0, -0.1, 0)
      shoulder.add(upper)

      const elbow = new THREE.Group()
      elbow.position.set(0, -0.2, 0)
      shoulder.add(elbow)

      const forearm = new THREE.Mesh(forearmGeometry, skin)
      forearm.position.set(0, -0.09, 0)
      elbow.add(forearm)

      const hand = new THREE.Mesh(handGeometry, skin)
      hand.position.set(0, -0.19, 0)
      elbow.add(hand)

      body.add(shoulder)
      return { shoulder, elbow }
    }

    const left = addArm(-1)
    const right = addArm(1)
    const mug = new THREE.Mesh(cupGeometry, lambert('#fffaf3'))
    mug.position.set(0.01, -0.22, -0.03)
    right.elbow.add(mug)

    const paper = new THREE.Mesh(unitBox, lambert('#fffaf3'))
    paper.scale.set(0.38, 0.26, 0.018)
    paper.position.set(0, 1.0, -0.36)
    paper.rotation.x = -0.45
    body.add(paper)

    const position = view.isOrchestrator
      ? ORCHESTRATOR_HOME
      : chairWorld(view.room, view.seat)
    group.position.set(position.x, 0, position.z)
    agentsRoot.add(group)

    const label = document.createElement('button')
    label.type = 'button'
    label.className = 'agent-label'
    label.dataset.overview = mode === 'all' ? 'true' : 'false'
    label.style.setProperty('--agent-color', view.color)
    label.dataset.orchestrator = view.isOrchestrator ? 'true' : 'false'
    const dot = document.createElement('span')
    dot.className = 'agent-dot'
    const who = document.createElement('span')
    who.className = 'agent-who'
    who.textContent = view.name
    const what = document.createElement('span')
    what.className = 'agent-what'
    const alert = document.createElement('span')
    alert.className = 'agent-alert'
    alert.textContent = '!'
    label.append(dot, who, what, alert)
    label.addEventListener('click', () => options.onSelect?.(view.id))
    overlay?.append(label)

    const state: AgentVisual = {
      room: view.room,
      seat: view.seat,
      homeX: position.x,
      homeZ: position.z,
      isOrchestrator: view.isOrchestrator,
      color: view.color,
      skinHex,
      hairHex,
      status: view.status,
      taskBlocked: view.taskBlocked,
      title: '',
      group,
      body,
      headGroup,
      legLeft,
      legRight,
      armLeft: left.shoulder,
      armRight: right.shoulder,
      elbowLeft: left.elbow,
      elbowRight: right.elbow,
      paper,
      mug,
      pin,
      headset,
      sleepBubble,
      shirt,
      skin,
      hair,
      pants,
      label,
      labelWhat: what,
      labelAlert: alert,
      labelWidth: 130,
      labelHeight: 28,
      labelSuppressed: false,
      phase: phaseFor(view.id),
    }

    applyStatus(state)
    updateAgentLabel(state, view)
    poseAgent(state, 0, true)
    return state
  }

  function applyStatus(state: AgentVisual): void {
    const offline = state.status === 'offline'
    if (offline) {
      state.shirt.color.copy(mutedColor(state.color))
      state.skin.color.copy(mutedColor(state.skinHex))
      state.hair.color.copy(mutedColor(state.hairHex))
      state.pants.color.copy(mutedColor(PANTS_ONLINE))
    } else {
      state.shirt.color.set(state.color)
      state.skin.color.set(state.skinHex)
      state.hair.color.set(state.hairHex)
      state.pants.color.set(PANTS_ONLINE)
    }
    state.label.dataset.status = state.status
  }

  function updateAgentLabel(state: AgentVisual, view: DeskView): void {
    const activity = activityFor(view)
    if (state.title !== activity) {
      state.title = activity
      state.labelWhat.textContent = activity
    }
    const showAlert = view.status === 'blocked' || (view.status !== 'offline' && view.taskBlocked)
    state.label.dataset.status = view.status
    state.label.dataset.compact = view.status === 'offline' ? 'true' : 'false'
    state.labelAlert.hidden = !showAlert
    const alertCopy = showAlert && activity !== 'Terhambat' ? ', terhambat' : ''
    const taskCopy = view.taskTitle === 'Tanpa tugas' ? '' : `, ${view.taskTitle}`
    state.label.setAttribute('aria-label', `${view.name}: ${activity}${taskCopy}${alertCopy}`)
    state.label.title = view.taskTitle === 'Tanpa tugas' ? `${view.name}: ${activity}` : view.taskTitle
  }

  function poseAgent(state: AgentVisual, time: number, still: boolean): void {
    const { body, headGroup, legLeft, legRight, armLeft, armRight, elbowLeft, elbowRight, mug } = state
    const home = state.isOrchestrator
      ? { x: state.homeX, z: state.homeZ }
      : chairWorld(state.room, state.seat)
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
          activity.seated && (Math.abs(activity.x - home.x) > 0.1 || Math.abs(activity.z - home.z) > 0.1)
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

  const pulseColor = new THREE.Color()

  function updateDesksAndAgents(time: number, still: boolean): void {
    if (!still) {
      for (const leaf of swayingLeaves) {
        leaf.mesh.rotation.z = Math.sin(time * 1.2 + leaf.phase) * 0.045
      }
    }

    const selectedRoom = mode === 'all' ? null : (ROOMS.find((room) => room.id === mode) ?? null)
    for (const state of agentStates.values()) {
      poseAgent(state, time, still)

      const inSelectedRoom =
        selectedRoom !== null &&
        Math.abs(state.group.position.x - selectedRoom.x) <= selectedRoom.width / 2 + 0.25 &&
        Math.abs(state.group.position.z) <= ROOM_DEPTH / 2 + 0.6
      state.group.visible = mode === 'all' || state.room === mode || inSelectedRoom
      if (!state.group.visible) continue

      const desk = desks.get(`${state.room}:${state.seat}`)
      if (desk) {
        if ((state.status === 'blocked' || state.taskBlocked) && state.status !== 'offline') {
          desk.topMat.emissive.set('#e4572e')
          desk.topMat.emissiveIntensity = still ? 0.16 : 0.08 + 0.14 * (0.5 + 0.5 * Math.sin(time * 4))
        } else {
          desk.topMat.emissiveIntensity = 0
        }

        if (!still && state.status === 'working') {
          const glow = 0.92 + 0.12 * Math.sin(time * 3.1 + state.phase)
          pulseColor.set(desk.baseScreenColor).multiplyScalar(glow)
          desk.screenMat.color.copy(pulseColor)
        } else {
          desk.screenMat.color.set(desk.baseScreenColor)
        }

        const showSteam = !still && state.status === 'working'
        desk.steam.visible = showSteam
        if (showSteam) {
          const cycle = (time * 0.65 + state.phase) % 1
          const pos = seatPosition(state.room, state.seat)
          desk.steam.position.set(pos.x + 0.4, 0.96 + cycle * 0.22, pos.z + 0.08)
          desk.steam.scale.setScalar(0.65 + cycle * 0.6)
          desk.steamMat.opacity = (1 - cycle) * 0.42
        }
      }
    }
  }

  const projected = new THREE.Vector3()
  let lastLabelLayout = 0
  const LABEL_LAYOUT_MS = 160

  function updateLabels(): void {
    const width = canvas.clientWidth
    const height = canvas.clientHeight
    if (!overlay || width < 1 || height < 1) return

    const now = performance.now()
    const layout = now - lastLabelLayout >= LABEL_LAYOUT_MS
    if (layout) lastLabelLayout = now

    const visible: { state: AgentVisual; left: number; top: number }[] = []
    for (const state of agentStates.values()) {
      if (!state.group.visible || (mode === 'all' && state.status === 'offline' && !state.isOrchestrator)) {
        state.label.hidden = true
        continue
      }

      projected.set(state.group.position.x, LABEL_HEIGHT, state.group.position.z - 0.04)
      projected.project(camera)
      if (projected.z > 1 || projected.z < -1 || Math.abs(projected.x) > 1.25 || Math.abs(projected.y) > 1.25) {
        state.label.hidden = true
        continue
      }

      if (layout) {
        // Measure with the real width once, then only reposition until the next layout tick.
        state.label.hidden = false
        state.labelWidth = state.label.offsetWidth || state.labelWidth || 130
        state.labelHeight = state.label.offsetHeight || 28
      }

      const rawLeft = (projected.x * 0.5 + 0.5) * width
      const left = Math.min(
        Math.max(rawLeft, state.labelWidth / 2 + 10),
        Math.max(state.labelWidth / 2 + 10, width - state.labelWidth / 2 - 10),
      )
      const anchorTop = (-projected.y * 0.5 + 0.5) * height
      const top = Math.max(anchorTop + (state.status === 'blocked' ? 32 : state.isOrchestrator ? -20 : 0), 100)
      state.label.style.transform = `translate(-50%, -100%) translate(${left.toFixed(1)}px, ${top.toFixed(1)}px)`
      visible.push({ state, left, top })
    }

    if (!layout) return

    // Blocked and reviewing agents matter most, then working, idle, and offline.
    const priority: Record<AgentStatus, number> = {
      blocked: 0,
      reviewing: 1,
      working: 2,
      idle: 3,
      offline: 4,
    }
    visible.sort((a, b) => {
      const blockedA = a.state.status === 'blocked'
      const blockedB = b.state.status === 'blocked'
      if (blockedA !== blockedB) return blockedA ? -1 : 1
      if (a.state.isOrchestrator !== b.state.isOrchestrator) return a.state.isOrchestrator ? -1 : 1
      const rank = priority[a.state.status] - priority[b.state.status]
      if (rank !== 0) return rank
      return a.top - b.top
    })

    type Rect = { left: number; right: number; top: number; bottom: number }
    const placed: Rect[] = []
    const overlaps = (a: Rect, b: Rect, margin: number): boolean =>
      a.left < b.right + margin && a.right > b.left - margin && a.top < b.bottom + margin && a.bottom > b.top - margin

    for (const item of visible) {
      const box: Rect = {
        left: item.left - item.state.labelWidth / 2 - 3,
        right: item.left + item.state.labelWidth / 2 + 3,
        top: item.top - item.state.labelHeight - 5,
        bottom: item.top - 1,
      }
      // Extra clearance to reappear keeps names from blinking at the edge of a collision.
      const margin = item.state.labelSuppressed ? 9 : 3
      if (
        box.top < 56 ||
        box.bottom > height - 10 ||
        placed.some((other) => overlaps(other, box, margin))
      ) {
        item.state.label.hidden = true
        item.state.labelSuppressed = true
        continue
      }
      placed.push(box)
      item.state.label.hidden = false
      item.state.labelSuppressed = false
    }
  }

  function removeAgent(state: AgentVisual): void {
    agentsRoot.remove(state.group)
    state.label.remove()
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
    if (controls.enableDamping) controls.update()
    updateDesksAndAgents(time / 1000, false)
    renderer.render(scene, camera)
    updateLabels()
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
    updateLabels()
    start()
  }

  document.addEventListener('visibilitychange', onVisibilityChange)

  function resize(): void {
    const width = canvas.clientWidth
    const height = canvas.clientHeight
    if (width < 1 || height < 1) return
    aspect = width / height
    renderer.setSize(width, height, false)
    applyFrustum(false)
    renderer.render(scene, camera)
    updateLabels()
  }

  const raycaster = new THREE.Raycaster()
  const pointer = new THREE.Vector2()
  let press: { x: number; y: number } | null = null

  function onPointerDown(event: PointerEvent): void {
    if (event.pointerType === 'mouse' && event.button !== 0) return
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
    for (const state of agentStates.values()) if (state.group.visible) targets.push(state.group)
    const hit = raycaster.intersectObjects(targets, true)[0]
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

  frame(true)
  resize()
  start()

  function setZoom(nextZoom: number): void {
    camera.zoom = clampZoom(nextZoom)
    camera.updateProjectionMatrix()
    if (document.visibilityState !== 'hidden') {
      renderer.render(scene, camera)
      updateLabels()
    }
  }

  return {
    setSnapshot(snapshot: Snapshot): void {
      const seen = new Set<string>()
      const neededDesks = new Map<
        string,
        { room: RoomConfig; seat: number; status: AgentStatus; taskBlocked: boolean }
      >()

      const allViews: DeskView[] = []
      for (const room of ROOMS) {
        const views = deskViews(snapshot, room.id)
        allViews.push(...views)
        if (views.length === 0) {
          neededDesks.set(`${room.id}:1`, {
            room,
            seat: 1,
            status: 'offline',
            taskBlocked: false,
          })
        }
        for (const view of views) {
          seen.add(view.id)
          neededDesks.set(`${view.room}:${view.seat}`, {
            room,
            seat: view.seat,
            status: view.status,
            taskBlocked: view.taskBlocked,
          })
        }
      }
      const boss = orchestratorView(snapshot)
      if (boss) {
        seen.add(boss.id)
        allViews.push(boss)
      }

      for (const [key, desk] of desks) {
        if (!neededDesks.has(key)) {
          desk.group.parent?.remove(desk.group)
          desk.screenMat.dispose()
          desk.topMat.dispose()
          desk.lampMat.dispose()
          desk.steamMat.dispose()
          desks.delete(key)
        }
      }
      for (const [key, info] of neededDesks) {
        const group = roomGroups.get(info.room.id)
        if (!group) continue
        let desk = desks.get(key)
        if (!desk) {
          const pos = seatPosition(info.room.id, info.seat)
          desk = createDesk(group, pos.x, pos.z, info.status, info.taskBlocked)
          desks.set(key, desk)
        } else {
          desk.baseScreenColor = screenColorFor(info.status, info.taskBlocked)
          desk.screenMat.color.set(desk.baseScreenColor)
          desk.lampMat.color.set(info.status === 'offline' ? '#49415e' : '#ffe89e')
        }
      }

      for (const view of allViews) {
        let state = agentStates.get(view.id)
        if (!state) {
          state = createAgent(view)
          agentStates.set(view.id, state)
        } else {
          if (state.room !== view.room || state.seat !== view.seat) {
            state.room = view.room
            state.seat = view.seat
            const position = view.isOrchestrator ? ORCHESTRATOR_HOME : chairWorld(view.room, view.seat)
            state.homeX = position.x
            state.homeZ = position.z
            state.group.position.set(position.x, 0, position.z)
          }
          if (state.isOrchestrator !== view.isOrchestrator) {
            state.isOrchestrator = view.isOrchestrator
            state.pin.visible = view.isOrchestrator
            state.label.dataset.orchestrator = view.isOrchestrator ? 'true' : 'false'
          }
          if (state.color !== view.color) {
            state.color = view.color
            state.label.style.setProperty('--agent-color', view.color)
            applyStatus(state)
          }
          if (state.status !== view.status || state.taskBlocked !== view.taskBlocked) {
            state.status = view.status
            state.taskBlocked = view.taskBlocked
            applyStatus(state)
            poseAgent(state, performance.now() / 1000, reducedMotion)
          }
          updateAgentLabel(state, view)
        }
      }

      for (const [id, state] of agentStates) {
        if (seen.has(id)) continue
        removeAgent(state)
        agentStates.delete(id)
      }

      refreshVisibility()
      if (!running) {
        updateDesksAndAgents(reducedMotion ? 0 : performance.now() / 1000, reducedMotion)
        if (document.visibilityState !== 'hidden') {
          renderer.render(scene, camera)
          updateLabels()
        }
      }
    },
    setRoom(room: Room | 'all'): void {
      mode = room
      frame(true)
    },
    zoomIn(): void {
      setZoom(camera.zoom * ZOOM_STEP)
    },
    zoomOut(): void {
      setZoom(camera.zoom / ZOOM_STEP)
    },
    resetView(): void {
      frame(true)
    },
    resize,
    dispose(): void {
      stop()
      controls.dispose()
      document.removeEventListener('visibilitychange', onVisibilityChange)
      canvas.removeEventListener('pointerdown', onPointerDown)
      canvas.removeEventListener('pointerup', onPointerUp)
      canvas.removeEventListener('pointercancel', onPointerCancel)
      for (const state of agentStates.values()) state.label.remove()
      scene.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return
        object.geometry.dispose()
        const material = object.material
        if (Array.isArray(material)) for (const entry of material) entry.dispose()
        else material.dispose()
      })
      for (const material of lambertCache.values()) material.dispose()
      for (const material of basicCache.values()) material.dispose()
      for (const texture of textures) texture.dispose()
      contactShadowMat.dispose()
      hitMaterial.dispose()
      agentStates.clear()
      desks.clear()
      renderer.dispose()
    },
  }
}
