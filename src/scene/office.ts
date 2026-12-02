import * as THREE from 'three'
import type { Room, Snapshot } from '../../lib/types.ts'
import { ROOMS, ROOM_DEPTH, seatPosition, type RoomConfig } from './layout.ts'

export interface OfficeOptions {
  mobile: boolean
  reducedMotion?: boolean
  onSelect?: (agentId: string | null) => void
}

export interface OfficeHandle {
  setSnapshot(snapshot: Snapshot): void
  setRoom(room: Room | 'all'): void
  resize(): void
  dispose(): void
}

const ROOM_HEIGHT = 3
const FLOOR_THICKNESS = 0.3
const ISO_DISTANCE = 24

// Warm isometric diorama. Static decor only; live agent meshes arrive in Task 14.
export function createOffice(canvas: HTMLCanvasElement, options: OfficeOptions): OfficeHandle {
  const { mobile, reducedMotion = false } = options
  // Kept for Task 14 selection wiring so the public handle does not change.
  void options.onSelect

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

  function box(
    parent: THREE.Object3D,
    color: string,
    x: number,
    y: number,
    z: number,
    width: number,
    height: number,
    depth: number,
  ): THREE.Mesh {
    const mesh = new THREE.Mesh(unitBox, lambert(color))
    mesh.scale.set(width, height, depth)
    mesh.position.set(x, y, z)
    parent.add(mesh)
    return mesh
  }

  function addRug(parent: THREE.Object3D, room: RoomConfig): void {
    const rug = new THREE.Mesh(rugGeometry, lambert(room.rug))
    rug.rotation.x = -Math.PI / 2
    rug.scale.set(room.width * 0.8, ROOM_DEPTH * 0.86, 1)
    rug.position.set(room.x, 0.015, 0)
    parent.add(rug)
  }

  function addWorkstation(parent: THREE.Object3D, x: number, z: number, accent: string): void {
    const group = new THREE.Group()
    group.position.set(x, 0, z)

    box(group, '#b07a50', 0, 0.84, 0, 2.2, 0.12, 1.1)
    box(group, '#8a5d3b', -0.96, 0.42, 0, 0.12, 0.84, 1)
    box(group, '#8a5d3b', 0.96, 0.42, 0, 0.12, 0.84, 1)

    box(group, '#2b2118', 0, 0.93, -0.3, 0.44, 0.06, 0.26)
    box(group, '#2b2118', 0, 1.06, -0.3, 0.1, 0.32, 0.1)
    box(group, '#2b2118', 0, 1.4, -0.3, 0.76, 0.46, 0.06)
    const screen = new THREE.Mesh(unitBox, basic(accent))
    screen.scale.set(0.62, 0.34, 0.012)
    screen.position.set(0, 1.4, -0.265)
    group.add(screen)

    box(group, '#3f352c', 0, 0.03, 0.95, 0.52, 0.06, 0.52)
    box(group, '#3f352c', 0, 0.24, 0.95, 0.09, 0.42, 0.09)
    box(group, '#5b4a3a', 0, 0.48, 0.95, 0.62, 0.1, 0.62)
    box(group, '#5b4a3a', 0, 0.76, 1.2, 0.62, 0.5, 0.1)

    parent.add(group)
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

  function addCabinet(parent: THREE.Object3D, x: number, z: number, accent: string): void {
    box(parent, '#9b6b45', x, 0.5, z, 1.8, 1, 0.55)
    box(parent, accent, x - 0.55, 1.12, z, 0.22, 0.24, 0.34)
    box(parent, '#f2b134', x - 0.28, 1.1, z, 0.18, 0.2, 0.3)
    box(parent, '#3a86ff', x + 0.02, 1.14, z, 0.2, 0.28, 0.32)
  }

  const roomGroups = new Map<Room, THREE.Group>()

  for (const room of ROOMS) {
    const group = new THREE.Group()
    roomGroups.set(room.id, group)

    const floor = new THREE.Mesh(unitBox, lambert(room.floor))
    floor.scale.set(room.width, FLOOR_THICKNESS, ROOM_DEPTH)
    floor.position.set(room.x, -FLOOR_THICKNESS / 2, 0)
    group.add(floor)

    addRug(group, room)

    for (let seat = 1; seat <= 6; seat++) {
      const position = seatPosition(room.id, seat)
      addWorkstation(group, position.x, position.z, room.rug)
    }

    addPlant(group, room.x - room.width / 2 + 0.75, ROOM_DEPTH / 2 - 0.75)
    addCabinet(group, room.x + room.width / 2 - 1.15, ROOM_DEPTH / 2 - 0.55, room.rug)

    scene.add(group)
  }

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

  function frame(): void {
    const targetX = mode === 'all' ? 0 : (ROOMS.find((room) => room.id === mode)?.x ?? 0)
    for (const [id, group] of roomGroups) group.visible = mode === 'all' || mode === id
    camera.position.set(targetX + ISO_DISTANCE, ISO_DISTANCE, ISO_DISTANCE)
    camera.lookAt(targetX, 0.6, 0)
    applyFrustum()
    renderer.render(scene, camera)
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
    renderer.render(scene, camera)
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

  frame()
  resize()
  start()

  let currentSnapshot: Snapshot | null = null

  return {
    setSnapshot(snapshot: Snapshot): void {
      // Retained for Task 14, which will reconcile agent meshes against this data.
      currentSnapshot = snapshot
      renderer.render(scene, camera)
    },
    setRoom(room: Room | 'all'): void {
      mode = room
      frame()
    },
    resize,
    dispose(): void {
      stop()
      document.removeEventListener('visibilitychange', onVisibilityChange)
      scene.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return
        object.geometry.dispose()
        const material = object.material
        if (Array.isArray(material)) {
          for (const entry of material) entry.dispose()
        } else {
          material.dispose()
        }
      })
      renderer.dispose()
    },
  }
}
