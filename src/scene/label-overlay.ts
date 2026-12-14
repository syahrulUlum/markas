import { Vector3, type Camera, type Object3D } from 'three'
import type { AgentStatus, Room } from '../../lib/types.ts'
import { agentActivityForStatus } from './agent-pose.ts'
import type { DeskView } from './layout.ts'

const LABEL_HEIGHT = 2.2
const LABEL_LAYOUT_MS = 160

export interface LabelParts {
  label: HTMLButtonElement
  labelWhat: HTMLSpanElement
  labelAlert: HTMLSpanElement
  labelWidth: number
  labelHeight: number
  labelSuppressed: boolean
}

export interface LabelHost extends LabelParts {
  status: AgentStatus
  isOrchestrator: boolean
  group: Object3D
}

interface VisibleLabel {
  state: LabelHost
  left: number
  top: number
}

interface Rect {
  left: number
  right: number
  top: number
  bottom: number
}

export class AgentLabels {
  readonly #overlay: HTMLElement | undefined
  readonly #projected = new Vector3()
  #lastLayout = 0

  constructor(overlay: HTMLElement | undefined) {
    this.#overlay = overlay
  }

  create(view: DeskView, mode: Room | 'all', onSelect: (agentId: string) => void): LabelParts {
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
    label.addEventListener('click', () => onSelect(view.id))
    this.#overlay?.append(label)
    return {
      label,
      labelWhat: what,
      labelAlert: alert,
      labelWidth: 130,
      labelHeight: 28,
      labelSuppressed: false,
    }
  }

  update(state: LabelHost, view: DeskView): void {
    const activity = agentActivityForStatus(view.status)
    if (state.labelWhat.textContent !== activity) {
      state.labelWhat.textContent = activity
    }
    const showAlert = view.status === 'blocked' || (view.status !== 'offline' && view.taskBlocked)
    state.label.dataset.status = view.status
    state.label.dataset.compact = view.status === 'offline' ? 'true' : 'false'
    state.labelAlert.hidden = !showAlert
    const alertCopy = showAlert && activity !== 'Terhambat' ? ', terhambat' : ''
    const taskCopy = view.taskTitle === 'Tanpa tugas' ? '' : `, ${view.taskTitle}`
    state.label.setAttribute('aria-label', `${view.name}: ${activity}${taskCopy}${alertCopy}`)
    state.label.title =
      view.taskTitle === 'Tanpa tugas' ? `${view.name}: ${activity}` : view.taskTitle
  }

  layout(states: Iterable<LabelHost>, camera: Camera, canvas: HTMLCanvasElement, mode: Room | 'all'): void {
    const width = canvas.clientWidth
    const height = canvas.clientHeight
    if (!this.#overlay || width < 1 || height < 1) return

    const now = performance.now()
    const layout = now - this.#lastLayout >= LABEL_LAYOUT_MS
    if (layout) this.#lastLayout = now

    const visible: VisibleLabel[] = []
    for (const state of states) {
      if (
        !state.group.visible ||
        (mode === 'all' && state.status === 'offline' && !state.isOrchestrator)
      ) {
        state.label.hidden = true
        continue
      }

      this.#projected.set(state.group.position.x, LABEL_HEIGHT, state.group.position.z - 0.04)
      this.#projected.project(camera)
      if (
        this.#projected.z > 1 ||
        this.#projected.z < -1 ||
        Math.abs(this.#projected.x) > 1.25 ||
        Math.abs(this.#projected.y) > 1.25
      ) {
        state.label.hidden = true
        continue
      }

      if (layout) {
        // Measure with the real width once, then only reposition until the next layout tick.
        state.label.hidden = false
        state.labelWidth = state.label.offsetWidth || state.labelWidth || 130
        state.labelHeight = state.label.offsetHeight || 28
      }

      const rawLeft = (this.#projected.x * 0.5 + 0.5) * width
      const left = Math.min(
        Math.max(rawLeft, state.labelWidth / 2 + 10),
        Math.max(state.labelWidth / 2 + 10, width - state.labelWidth / 2 - 10),
      )
      const anchorTop = (-this.#projected.y * 0.5 + 0.5) * height
      const top = Math.max(
        anchorTop + (state.status === 'blocked' ? 32 : state.isOrchestrator ? -20 : 0),
        100,
      )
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
      if (a.state.isOrchestrator !== b.state.isOrchestrator) {
        return a.state.isOrchestrator ? -1 : 1
      }
      const rank = priority[a.state.status] - priority[b.state.status]
      if (rank !== 0) return rank
      return a.top - b.top
    })

    const placed: Rect[] = []
    const overlaps = (a: Rect, b: Rect, margin: number): boolean =>
      a.left < b.right + margin &&
      a.right > b.left - margin &&
      a.top < b.bottom + margin &&
      a.bottom > b.top - margin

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

  remove(state: LabelHost): void {
    state.label.remove()
  }
}
