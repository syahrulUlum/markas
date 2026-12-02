import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { AgentStatus, Room, Snapshot } from '../../lib/types.ts'
import {
  deskViews,
  ROOMS,
  ROOM_DEPTH,
  seatPosition,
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
  resize(): void
  dispose(): void
}

interface AgentVisual {
  room: Room
  seat: number
  color: string
  status: AgentStatus
  title: string
  group: THREE.Group
  body: THREE.Group
  armLeft: THREE.Group
  armRight: THREE.Group
  elbowLeft: THREE.Group
  elbowRight: THREE.Group
  paper: THREE.Mesh
  mug: THREE.Mesh
  shirt: THREE.MeshLambertMaterial
  skin: THREE.MeshLambertMaterial
  hair: THREE.MeshLambertMaterial
  pants: THREE.MeshLambertMaterial
  label: HTMLButtonElement
  labelWhat: HTMLSpanElement
  labelAlert: HTMLSpanElement
  phase: number
}

const ROOM_HEIGHT = 3.3
const CHAIR_Z = 1.02
const LABEL_HEIGHT = 2.15
const ISO_DISTANCE = 22
const TITLE_LIMIT = 32

const SKIN = ['#f1c7a5', '#d9a07b', '#c68863', '#e8b896', '#b97a56', '#f0c09c']
const HAIR = ['#2b1d16', '#1b1330', '#5a3825', '#7a4a2a', '#1b1330', '#3a2a20']

function phaseFor(id: string): number {
  let hash = 0
  for (let index = 0; index < id.length; index++) hash = (hash * 31 + id.charCodeAt(index)) % 997
  return (hash / 997) * Math.PI * 2
}

function shortTitle(title: string): string {
  return title.length > TITLE_LIMIT ? `${title.slice(0, TITLE_LIMIT - 1)}…` : title
}

function activityFor(view: DeskView): string {
  switch (view.status) {
    case 'working':
      return view.taskTitle === 'Tanpa tugas' ? 'Bekerja' : shortTitle(view.taskTitle)
    case 'reviewing':
      return 'Review'
    case 'idle':
      return 'Santai'
    case 'blocked':
      return 'Terhambat'
    case 'offline':
      return 'Offline'
  }
}

function buildChairGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = []
  const add = (x: number, y: number, z: number, width: number, height: number, depth: number): void => {
    const part = new THREE.BoxGeometry(width, height, depth)
    part.translate(x, y, z)
    parts.push(part)
  }
  add(0, 0.03, 0, 0.55, 0.06, 0.55)
  add(0, 0.24, 0, 0.08, 0.42, 0.08)
  add(0, 0.47, 0, 0.6, 0.09, 0.6)
  add(0, 0.76, 0.27, 0.6, 0.48, 0.09)
  add(-0.3, 0.62, 0.1, 0.07, 0.3, 0.4)
  add(0.3, 0.62, 0.1, 0.07, 0.3, 0.4)

  const merged = mergeGeometries(parts)
  for (const part of parts) part.dispose()
  if (!merged) throw new Error('Failed to merge chair geometry')
  return merged
}

export function createOffice(canvas: HTMLCanvasElement, options: OfficeOptions): OfficeHandle {
  const { mobile, reducedMotion = false, overlay } = options

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !mobile })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, mobile ? 1.5 : 2))
  renderer.shadowMap.enabled = false

  const scene = new THREE.Scene()
  scene.background = new THREE.Color('#a9ce7e')

  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200)

  scene.add(new THREE.HemisphereLight('#fff7e8', '#78935c', 1.25))
  const sun = new THREE.DirectionalLight('#fff0d4', 1.6)
  sun.position.set(18, 28, 14)
  scene.add(sun)
  scene.add(new THREE.AmbientLight('#ffffff', 0.22))

  const unitBox = new THREE.BoxGeometry(1, 1, 1)
  const rugGeometry = new THREE.PlaneGeometry(1, 1)
  const potGeometry = new THREE.CylinderGeometry(0.28, 0.36, 0.48, 8)
  const leafGeometry = new THREE.IcosahedronGeometry(0.44, 0)
  const treeLeafGeometry = new THREE.IcosahedronGeometry(1, 1)
  const trunkGeometry = new THREE.CylinderGeometry(0.16, 0.22, 1.5, 7)
  const headGeometry = new THREE.SphereGeometry(0.21, 16, 12)
  const hairGeometry = new THREE.SphereGeometry(0.22, 12, 8)
  const cupGeometry = new THREE.CylinderGeometry(0.06, 0.05, 0.12, 8)
  const chairGeometry = buildChairGeometry()
  const hitMaterial = new THREE.MeshBasicMaterial({ visible: false })

  const lambertCache = new Map<string, THREE.MeshLambertMaterial>()
  const basicCache = new Map<string, THREE.MeshBasicMaterial>()

  function lambert(color: string): THREE.MeshLambertMaterial {
    let material = lambertCache.get(color)
    if (!material) {
      material = new THREE.MeshLambertMaterial({ color })
      lambertCache.set(color, material)
    }
    return material
  }

  function makeWoodTexture(): THREE.CanvasTexture {
    const canvasTexture = document.createElement('canvas')
    canvasTexture.width = 256
    canvasTexture.height = 256
    const ctx = canvasTexture.getContext('2d')
    if (ctx) {
      ctx.fillStyle = '#d8b184'
      ctx.fillRect(0, 0, 256, 256)
      for (let row = 0; row < 8; row++) {
        ctx.fillStyle = row % 2 === 0 ? '#d1a878' : '#dcb98d'
        ctx.fillRect(0, row * 32, 256, 30)
        ctx.fillStyle = 'rgba(120, 78, 48, 0.2)'
        ctx.fillRect(0, row * 32 + 30, 256, 2)
        for (let grain = 0; grain < 4; grain++) {
          ctx.fillStyle = `rgba(120, 78, 48, ${0.04 + grain * 0.012})`
          ctx.fillRect((row * 53 + grain * 67) % 256, row * 32 + 6 + grain * 5, 90, 1)
        }
      }
    }
    const texture = new THREE.CanvasTexture(canvasTexture)
    texture.wrapS = THREE.RepeatWrapping
    texture.wrapT = THREE.RepeatWrapping
    texture.repeat.set(7, 3)
    texture.colorSpace = THREE.SRGBColorSpace
    return texture
  }

  const woodTexture = makeWoodTexture()

  function basic(color: string): THREE.MeshBasicMaterial {
    let material = basicCache.get(color)
    if (!material) {
      material = new THREE.MeshBasicMaterial({ color })
      basicCache.set(color, material)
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

  function flushBoxes(parent: THREE.Object3D, batches: BoxBatches): void {
    for (const [material, matrices] of batches) {
      const mesh = new THREE.InstancedMesh(unitBox, material, matrices.length)
      for (let index = 0; index < matrices.length; index++) mesh.setMatrixAt(index, matrices[index])
      mesh.instanceMatrix.needsUpdate = true
      parent.add(mesh)
    }
  }

  // Grass, path, and the shared office shell.
  const grass = new THREE.Mesh(new THREE.PlaneGeometry(84, 52), lambert('#88b45d'))
  grass.rotation.x = -Math.PI / 2
  grass.position.set(0, -0.42, 0)
  scene.add(grass)

  const path = new THREE.Mesh(new THREE.PlaneGeometry(50, 5.4), lambert('#c9c0a4'))
  path.rotation.x = -Math.PI / 2
  path.position.set(0, -0.4, 8.2)
  scene.add(path)

  boxWith(scene, lambert('#b37d50'), 0, -0.22, 0, 26.6, 0.38, 9.4)
  boxWith(scene, lambert('#ead7b7'), 0, -0.015, 0, 26, 0.12, 9)
  const woodFloor = new THREE.Mesh(
    new THREE.PlaneGeometry(26, 9),
    new THREE.MeshLambertMaterial({ map: woodTexture }),
  )
  woodFloor.rotation.x = -Math.PI / 2
  woodFloor.position.set(0, 0.052, 0)
  scene.add(woodFloor)
  boxWith(scene, lambert('#f7f0e5'), 0, 1.7, -4.72, 26.4, 3.4, 0.32)
  boxWith(scene, lambert('#f2e9db'), 0, 0.12, -4.54, 26.4, 0.24, 0.06)
  boxWith(scene, lambert('#e4d5c1'), 0, 3.46, -4.72, 26.6, 0.12, 0.42)
  boxWith(scene, lambert('#f4ebdf'), -13.2, 1.7, 0, 0.32, 3.4, 9.4)
  boxWith(scene, lambert('#f4ebdf'), 13.2, 1.7, 0, 0.32, 3.4, 9.4)
  boxWith(scene, lambert('#e4d5c1'), 0, 0.1, 4.5, 26.2, 0.3, 0.16)

  function addWindow(x: number, y: number, z: number, width: number, height: number): void {
    boxWith(scene, lambert('#3b3550'), x, y, z, width + 0.18, height + 0.18, 0.08)
    boxWith(scene, basic('#abdbe8'), x, y, z + 0.05, width, height, 0.04)
    boxWith(scene, lambert('#f7f0e5'), x, y, z + 0.09, 0.05, height, 0.04)
    boxWith(scene, lambert('#f7f0e5'), x, y + height * 0.2, z + 0.09, width, 0.05, 0.04)
    boxWith(scene, lambert('#d7c5ac'), x, y - height / 2 - 0.14, z + 0.04, width + 0.3, 0.1, 0.18)
  }

  for (const room of ROOMS) {
    addWindow(room.x - 1.55, 2.15, -4.52, 1.55, 1.35)
    addWindow(room.x + 1.55, 2.15, -4.52, 1.55, 1.35)
  }

  function addPlant(parent: THREE.Object3D, x: number, z: number, scale = 1): void {
    const pot = new THREE.Mesh(potGeometry, lambert('#a85c3c'))
    pot.position.set(x, 0.24 * scale, z)
    pot.scale.setScalar(scale)
    parent.add(pot)

    const leaves = new THREE.Mesh(leafGeometry, lambert('#4f7d45'))
    leaves.position.set(x, 0.82 * scale, z)
    leaves.scale.set(scale, scale * 1.15, scale)
    parent.add(leaves)
  }

  function addTree(x: number, z: number, scale = 1): void {
    const trunk = new THREE.Mesh(trunkGeometry, lambert('#7e5638'))
    trunk.position.set(x, 0.7 * scale, z)
    trunk.scale.setScalar(scale)
    scene.add(trunk)

    const crownA = new THREE.Mesh(treeLeafGeometry, lambert('#4b8a49'))
    crownA.position.set(x, 2.1 * scale, z)
    crownA.scale.setScalar(1.25 * scale)
    scene.add(crownA)

    const crownB = new THREE.Mesh(treeLeafGeometry, lambert('#5b9d53'))
    crownB.position.set(x - 0.55 * scale, 1.75 * scale, z + 0.35 * scale)
    crownB.scale.setScalar(0.82 * scale)
    scene.add(crownB)
  }

  for (const [x, z, scale] of [
    [-17, -5, 1.15],
    [-15, 6, 0.9],
    [-21, 4, 1.25],
    [16, -6, 1.1],
    [18, 5, 0.85],
    [11, 9, 1.3],
    [-8, -9, 0.8],
    [5, -10, 0.95],
  ] as const) {
    addTree(x, z, scale)
  }

  function addLamp(parent: THREE.Object3D, x: number, z: number): void {
    cylinder(parent, new THREE.CylinderGeometry(0.02, 0.02, 0.7, 5), lambert('#2b2a3d'), x, 3.0, z)
    cylinder(parent, new THREE.CylinderGeometry(0.52, 0.58, 0.2, 12), lambert('#34304d'), x, 2.7, z)
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), basic('#ffe2a8'))
    bulb.position.set(x, 2.57, z)
    parent.add(bulb)
  }

  function addCabinet(parent: THREE.Object3D, x: number, z: number, accent: string): void {
    boxWith(parent, lambert('#9b6b45'), x, 0.58, z, 2.1, 1.16, 0.55)
    boxWith(parent, lambert('#6f482e'), x, 1.18, z, 2.18, 0.08, 0.62)
    boxWith(parent, lambert(accent), x - 0.55, 0.92, z + 0.29, 0.18, 0.4, 0.02)
    boxWith(parent, lambert('#f2b134'), x - 0.22, 0.78, z + 0.3, 0.2, 0.18, 0.02)
    boxWith(parent, lambert('#3a86ff'), x + 0.16, 0.9, z + 0.3, 0.16, 0.3, 0.02)
  }

  function addWallArt(parent: THREE.Object3D, x: number, z: number, accent: string): void {
    boxWith(parent, lambert('#3b3550'), x, 2.05, z, 1.05, 0.82, 0.06)
    boxWith(parent, lambert('#fbf5ea'), x, 2.05, z + 0.04, 0.9, 0.68, 0.02)
    boxWith(parent, lambert(accent), x - 0.18, 1.97, z + 0.06, 0.32, 0.42, 0.01)
    boxWith(parent, lambert('#f2b134'), x + 0.22, 2.12, z + 0.06, 0.22, 0.22, 0.01)
    boxWith(parent, basic('#fbf5ea'), x + 0.2, 1.9, z + 0.06, 0.28, 0.02, 0.01)
  }

  function addChair(parent: THREE.Object3D, x: number, z: number, color = '#3b3452'): THREE.Mesh {
    const chair = new THREE.Mesh(chairGeometry, lambert(color))
    chair.position.set(x, 0, z)
    parent.add(chair)
    return chair
  }

  function addDeskBoxes(batches: BoxBatches, x: number, z: number, accent: string): void {
    batchBox(batches, lambert('#b98357'), x, 0.8, z, 1.8, 0.1, 0.86)
    batchBox(batches, lambert('#8a5c3b'), x - 0.78, 0.4, z, 0.1, 0.8, 0.72)
    batchBox(batches, lambert('#8a5c3b'), x + 0.78, 0.4, z, 0.1, 0.8, 0.72)
    batchBox(batches, lambert('#2c2739'), x, 0.9, z - 0.31, 0.34, 0.05, 0.22)
    batchBox(batches, lambert('#2c2739'), x, 1.03, z - 0.31, 0.08, 0.26, 0.08)
    batchBox(batches, lambert('#34304d'), x, 1.38, z - 0.3, 0.74, 0.44, 0.06)
    batchBox(batches, basic(accent), x, 1.38, z - 0.265, 0.58, 0.3, 0.01)
    batchBox(batches, lambert('#e9dcc8'), x, 0.87, z - 0.06, 0.5, 0.03, 0.18)
    batchBox(batches, basic('#fffaf3'), x + 0.55, 0.92, z - 0.16, 0.09, 0.12, 0.09)
    batchBox(batches, basic('#f2b134'), x + 0.55, 0.99, z - 0.16, 0.07, 0.02, 0.07)
  }

  function createDynamicDesk(
    parent: THREE.Object3D,
    x: number,
    z: number,
    accent: string,
  ): { group: THREE.Group; chair: THREE.Mesh } {
    const group = new THREE.Group()
    boxWith(group, lambert('#b98357'), x, 0.8, z, 1.8, 0.1, 0.86)
    boxWith(group, lambert('#8a5c3b'), x - 0.78, 0.4, z, 0.1, 0.8, 0.72)
    boxWith(group, lambert('#8a5c3b'), x + 0.78, 0.4, z, 0.1, 0.8, 0.72)
    boxWith(group, lambert('#2c2739'), x, 0.9, z - 0.31, 0.34, 0.05, 0.22)
    boxWith(group, lambert('#2c2739'), x, 1.03, z - 0.31, 0.08, 0.26, 0.08)
    boxWith(group, lambert('#34304d'), x, 1.38, z - 0.3, 0.74, 0.44, 0.06)
    boxWith(group, basic(accent), x, 1.38, z - 0.265, 0.58, 0.3, 0.01)
    boxWith(group, lambert('#e9dcc8'), x, 0.87, z - 0.06, 0.5, 0.03, 0.18)
    const chair = addChair(group, x, z + CHAIR_Z)
    parent.add(group)
    return { group, chair }
  }

  const roomGroups = new Map<Room, THREE.Group>()
  const staticChairs = new Map<string, THREE.Mesh>()
  const dynamicDesks = new Map<string, { group: THREE.Group; chair: THREE.Mesh }>()

  for (const room of ROOMS) {
    const group = new THREE.Group()
    roomGroups.set(room.id, group)
    scene.add(group)

    boxWith(group, lambert('#d8c3a3'), room.x, 0.055, 0.4, room.width * 0.88, 0.012, ROOM_DEPTH * 0.7)
    const rug = new THREE.Mesh(rugGeometry, lambert(room.rug))
    rug.rotation.x = -Math.PI / 2
    rug.scale.set(room.width * 0.8, ROOM_DEPTH * 0.62, 1)
    rug.position.set(room.x, 0.065, 0.45)
    group.add(rug)

    const batches: BoxBatches = new Map()
    for (let seat = 1; seat <= 6; seat++) {
      const position = seatPosition(room.id, seat)
      addDeskBoxes(batches, position.x, position.z, room.rug)
      const chair = addChair(group, position.x, position.z + CHAIR_Z)
      staticChairs.set(`${room.id}:${seat}`, chair)
    }
    flushBoxes(group, batches)

    addPlant(group, room.x - room.width / 2 + 0.65, ROOM_DEPTH / 2 - 0.7)
    addPlant(group, room.x + room.width / 2 - 0.65, ROOM_DEPTH / 2 - 0.7, 0.85)
    addCabinet(group, room.x - room.width / 2 + 1.35, -4.05, room.rug)
    addWallArt(group, room.x, -4.51, room.rug)
    addLamp(group, room.x, -0.7)

    if (room.id === 'bizdev') {
      boxWith(group, lambert('#b98357'), room.x, 0.36, 2.7, 1.5, 0.08, 0.8)
      boxWith(group, lambert('#7f5a3d'), room.x - 0.6, 0.18, 2.7, 0.07, 0.36, 0.65)
      boxWith(group, lambert('#7f5a3d'), room.x + 0.6, 0.18, 2.7, 0.07, 0.36, 0.65)
      addChair(group, room.x - 0.55, 3.35, '#8a5c3b')
      addChair(group, room.x + 0.55, 2.05, '#8a5c3b')
      boxWith(group, lambert('#37324f'), room.x + 2.55, 0.33, 2.75, 2.1, 0.48, 0.9)
      boxWith(group, lambert('#2b2742'), room.x + 2.55, 0.76, 3.16, 2.1, 0.66, 0.16)
      boxWith(group, lambert('#4a4268'), room.x + 1.55, 0.54, 2.75, 0.16, 0.42, 0.9)
      boxWith(group, lambert('#4a4268'), room.x + 3.55, 0.54, 2.75, 0.16, 0.42, 0.9)
    }

    if (room.id === 'keuangan') {
      boxWith(group, lambert('#37324f'), room.x, 0.32, 2.55, 2.7, 0.48, 0.95)
      boxWith(group, lambert('#2b2742'), room.x, 0.72, 2.98, 2.7, 0.7, 0.18)
      boxWith(group, lambert('#4a4268'), room.x - 1.15, 0.56, 2.55, 0.18, 0.44, 0.95)
      boxWith(group, lambert('#4a4268'), room.x + 1.15, 0.56, 2.55, 0.18, 0.44, 0.95)
      boxWith(group, lambert('#b98357'), room.x, 0.34, 3.55, 1.2, 0.08, 0.62)
      boxWith(group, lambert('#7f5a3d'), room.x - 0.45, 0.17, 3.55, 0.07, 0.34, 0.5)
      boxWith(group, lambert('#7f5a3d'), room.x + 0.45, 0.17, 3.55, 0.07, 0.34, 0.5)
    }

    if (room.id === 'studio') {
      boxWith(group, lambert('#f0e3cf'), room.x + 2.7, 0.5, 2.9, 1.8, 1, 0.72)
      boxWith(group, lambert('#b98357'), room.x + 2.7, 1.02, 2.9, 1.9, 0.08, 0.8)
      boxWith(group, lambert('#34304d'), room.x + 2.2, 1.32, 2.9, 0.42, 0.5, 0.34)
      boxWith(group, basic('#f2b134'), room.x + 2.2, 1.5, 2.72, 0.3, 0.12, 0.01)
      boxWith(group, lambert('#f7f0e5'), room.x + 3.05, 1.23, 2.9, 0.22, 0.3, 0.22)
      boxWith(group, basic('#e4572e'), room.x + 3.05, 1.42, 2.9, 0.16, 0.04, 0.16)
    }
  }

  // Mission board on the studio wall.
  boxWith(scene, lambert('#2b2a3d'), 7.9, 2.2, -4.48, 3.2, 1.8, 0.08)
  boxWith(scene, lambert('#f7f1e6'), 7.9, 2.2, -4.42, 3.0, 1.6, 0.04)
  const noteColors = ['#e4572e', '#f2b134', '#2a9d8f', '#3a86ff', '#ff5d8f']
  for (let index = 0; index < 10; index++) {
    const noteColor = noteColors[index % noteColors.length]
    boxWith(
      scene,
      lambert(noteColor),
      6.72 + (index % 5) * 0.58,
      2.55 - Math.floor(index / 5) * 0.62,
      -4.38,
      0.4,
      0.36,
      0.02,
    )
  }

  // A divider between each pair of rooms, with a doorway toward the front.
  for (const x of [-4.05, 4.05]) {
    boxWith(scene, lambert('#f4ebdf'), x, 0.8, -2.7, 0.2, 1.6, 3.5)
    boxWith(scene, lambert('#d7c5ac'), x, 1.62, -2.7, 0.3, 0.08, 3.6)
    boxWith(scene, lambert('#e8d8c1'), x, 0.32, 0.2, 0.2, 1.0, 2.1)
  }

  const agentsRoot = new THREE.Group()
  scene.add(agentsRoot)

  const agentStates = new Map<string, AgentVisual>()
  let mode: Room | 'all' = 'all'
  let aspect = 1

  function refreshVisibility(): void {
    for (const [id, group] of roomGroups) group.visible = mode === 'all' || mode === id
    for (const state of agentStates.values()) {
      state.group.visible = mode === 'all' || state.room === mode
    }
  }

  function applyFrustum(): void {
    const room = mode === 'all' ? null : ROOMS.find((candidate) => candidate.id === mode)
    const target = room ? { x: room.x, width: 9.4, height: 8.8 } : { x: 0, width: 30, height: 14 }
    const halfHeight = Math.max(target.height / 2, target.width / (2 * Math.max(aspect, 0.2)))
    const halfWidth = halfHeight * Math.max(aspect, 0.2)
    camera.left = -halfWidth
    camera.right = halfWidth
    camera.top = halfHeight
    camera.bottom = -halfHeight
    camera.position.set(target.x + 12, 14, 12)
    camera.lookAt(target.x, 1.1, 0.35)
    camera.updateProjectionMatrix()
  }

  function frame(): void {
    refreshVisibility()
    applyFrustum()
    renderer.render(scene, camera)
    updateLabels()
  }

  function chairWorld(room: Room, seat: number): { x: number; z: number } {
    const position = seatPosition(room, seat)
    return { x: position.x, z: position.z + CHAIR_Z }
  }

  function ensureDynamicDesk(room: Room, seat: number): void {
    if (seat <= 6) return
    const key = `${room}:${seat}`
    if (dynamicDesks.has(key)) return
    const group = roomGroups.get(room)
    if (!group) return
    const position = seatPosition(room, seat)
    const config = ROOMS.find((candidate) => candidate.id === room) ?? ROOMS[0]
    dynamicDesks.set(key, createDynamicDesk(group, position.x, position.z, config.rug))
  }

  function createAgent(view: DeskView): AgentVisual {
    const group = new THREE.Group()
    group.userData.agentId = view.id
    group.scale.setScalar(1.2)

    const chair = new THREE.Mesh(chairGeometry, lambert('#3b3452'))
    group.add(chair)

    const hitbox = new THREE.Mesh(unitBox, hitMaterial)
    hitbox.scale.set(2.0, 2.2, 0.9)
    hitbox.position.set(0, 1.05, -0.05)
    group.add(hitbox)

    const shirt = new THREE.MeshLambertMaterial({ color: view.color })
    const skinColor = SKIN[Math.floor(phaseFor(view.id) * SKIN.length) % SKIN.length]
    const hairColor = HAIR[Math.floor(phaseFor(`${view.id}h`) * HAIR.length) % HAIR.length]
    const skin = new THREE.MeshLambertMaterial({ color: skinColor })
    const hair = new THREE.MeshLambertMaterial({ color: hairColor })
    const pants = new THREE.MeshLambertMaterial({ color: '#3f344c' })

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
      boxWith(elbow, skin, 0, -0.1, 0, 0.1, 0.2, 0.1)
      body.add(shoulder)
      return { shoulder, elbow }
    }

    const left = addArm(-1)
    const right = addArm(1)
    const mug = new THREE.Mesh(cupGeometry, lambert('#fffaf3'))
    mug.position.set(0.02, -0.27, -0.03)
    right.elbow.add(mug)

    const paper = new THREE.Mesh(unitBox, lambert('#fffaf3'))
    paper.scale.set(0.44, 0.3, 0.02)
    paper.position.set(0, 1.03, -0.42)
    paper.rotation.x = -0.4
    body.add(paper)

    const position = chairWorld(view.room, view.seat)
    group.position.set(position.x, 0, position.z)
    agentsRoot.add(group)

    const label = document.createElement('button')
    label.type = 'button'
    label.className = 'agent-label'
    label.style.setProperty('--agent-color', view.color)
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
      color: view.color,
      status: view.status,
      title: '',
      group,
      body,
      armLeft: left.shoulder,
      armRight: right.shoulder,
      elbowLeft: left.elbow,
      elbowRight: right.elbow,
      paper,
      mug,
      shirt,
      skin,
      hair,
      pants,
      label,
      labelWhat: what,
      labelAlert: alert,
      phase: phaseFor(view.id),
    }

    applyStatus(state)
    updateAgentLabel(state, view)
    poseAgent(state, 0, true)
    return state
  }

  function applyStatus(state: AgentVisual): void {
    const offline = state.status === 'offline'
    for (const material of [state.shirt, state.skin, state.hair, state.pants]) {
      material.transparent = offline
      material.opacity = offline ? 0.38 : 1
      material.depthWrite = !offline
      material.needsUpdate = true
    }
    state.label.dataset.status = state.status
  }

  function updateAgentLabel(state: AgentVisual, view: DeskView): void {
    const activity = activityFor(view)
    if (state.title !== activity) {
      state.title = activity
      state.labelWhat.textContent = activity
    }
    state.label.dataset.status = view.status
    state.labelAlert.hidden = view.status !== 'blocked'
    state.label.setAttribute(
      'aria-label',
      `${view.name}: ${activity}${view.status === 'blocked' ? ', terhambat' : ''}`,
    )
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

    switch (state.status) {
      case 'working': {
        const beat = still ? 0 : Math.sin(time * 8 + state.phase) * 0.16
        body.rotation.x = -0.08
        armLeft.rotation.x = 0.8 + beat
        elbowLeft.rotation.x = 0.45 - beat
        armRight.rotation.x = 0.8 - beat
        elbowRight.rotation.x = 0.45 + beat
        break
      }
      case 'reviewing':
        body.rotation.x = 0.16
        armLeft.rotation.x = 0.8
        elbowLeft.rotation.x = 0.7
        armRight.rotation.x = 0.8
        elbowRight.rotation.x = 0.7
        state.paper.visible = true
        break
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
      case 'blocked':
      case 'offline':
        break
    }

    mug.rotation.x = -(body.rotation.x + armRight.rotation.x + elbowRight.rotation.x)
  }

  function poseAll(time: number, still: boolean): void {
    for (const state of agentStates.values()) poseAgent(state, time, still)
  }

  const projected = new THREE.Vector3()

  function updateLabels(): void {
    const width = canvas.clientWidth
    const height = canvas.clientHeight
    if (!overlay || width < 1 || height < 1) return

    const visible: { state: AgentVisual; left: number; top: number; width: number; height: number }[] = []
    for (const state of agentStates.values()) {
      const onStage = state.group.visible && (mode === 'all' || state.room === mode)
      if (!onStage) {
        state.label.hidden = true
        continue
      }

      projected.set(
        state.group.position.x,
        LABEL_HEIGHT + (state.seat % 3) * 0.55,
        state.group.position.z + 0.05,
      )
      projected.project(camera)
      if (projected.z > 1 || projected.z < -1 || Math.abs(projected.x) > 1.25 || Math.abs(projected.y) > 1.25) {
        state.label.hidden = true
        continue
      }

      state.label.hidden = false
      visible.push({
        state,
        left: Math.min(Math.max((projected.x * 0.5 + 0.5) * width, 54), width - 54),
        top: (-projected.y * 0.5 + 0.5) * height,
        width: state.label.offsetWidth || 160,
        height: state.label.offsetHeight || 24,
      })
    }

    const placed: { left: number; top: number; width: number; height: number }[] = []
    visible.sort((a, b) => a.top - b.top || a.left - b.left)
    const shifts = [0, -28, 28, -56, 56, -84, 84]

    for (const item of visible) {
      let chosen = item.top
      for (const shift of shifts) {
        const top = item.top + shift
        const box = {
          left: item.left,
          top: top - item.height,
          width: item.width,
          height: item.height,
        }
        const outside = box.top < 6 || top > height - 6
        const collides =
          !outside &&
          placed.some((other) => {
            const otherTop = other.top - other.height
            return (
              Math.abs(other.left - box.left) < (other.width + box.width) / 2 + 6 &&
              Math.abs(otherTop + other.height / 2 - (box.top + box.height / 2)) <
                (other.height + box.height) / 2 + 4
            )
          })
        if (!collides) {
          chosen = top
          break
        }
      }
      placed.push({ left: item.left, top: chosen, width: item.width, height: item.height })
      item.state.label.style.transform = `translate(-50%, -100%) translate(${item.left}px, ${chosen}px)`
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

  function animateAgents(time: number): void {
    for (const state of agentStates.values()) {
      if (!state.group.visible || state.status === 'offline') continue
      poseAgent(state, time, false)
    }
  }

  function loop(time: number): void {
    if (!running) return
    raf = requestAnimationFrame(loop)
    if (time - lastFrame < minFrameDelta) return
    lastFrame = time
    animateAgents(time / 1000)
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
    applyFrustum()
    renderer.render(scene, camera)
    updateLabels()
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
          ensureDynamicDesk(view.room, view.seat)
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
              state.label.style.setProperty('--agent-color', view.color)
            }
            if (state.status !== view.status) {
              state.status = view.status
              applyStatus(state)
              poseAgent(state, performance.now() / 1000, reducedMotion)
            }
            updateAgentLabel(state, view)
          }
        }
      }

      for (const [id, state] of agentStates) {
        if (seen.has(id)) continue
        removeAgent(state)
        agentStates.delete(id)
      }

      for (const [key, chair] of staticChairs) chair.visible = !occupied.has(key)
      for (const [key, desk] of dynamicDesks) desk.chair.visible = !occupied.has(key)

      refreshVisibility()
      if (!running) {
        poseAll(reducedMotion ? 0 : performance.now() / 1000, reducedMotion)
        if (document.visibilityState !== 'hidden') {
          renderer.render(scene, camera)
          updateLabels()
        }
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
      for (const state of agentStates.values()) state.label.remove()
      scene.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return
        if (object instanceof THREE.InstancedMesh) object.dispose()
        object.geometry.dispose()
        const material = object.material
        if (Array.isArray(material)) for (const entry of material) entry.dispose()
        else material.dispose()
      })
      for (const material of lambertCache.values()) material.dispose()
      for (const material of basicCache.values()) material.dispose()
      woodTexture.dispose()
      agentStates.clear()
      dynamicDesks.clear()
      staticChairs.clear()
      renderer.dispose()
    },
  }
}
