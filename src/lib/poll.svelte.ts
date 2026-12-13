import type { Snapshot } from '../../lib/types.ts'
import { fetchSnapshot } from './api.ts'
import { pollIntervalMs } from './poll.ts'

export type PollStatus = 'loading' | 'ready' | 'error'

export class SnapshotPoll {
  data = $state<Snapshot | null>(null)
  status = $state<PollStatus>('loading')
  error = $state<string | null>(null)

  #timer: ReturnType<typeof setInterval> | null = null
  #started = false
  #inFlight = false

  async refresh(): Promise<void> {
    if (this.#inFlight) return
    this.#inFlight = true
    try {
      this.data = await fetchSnapshot()
      this.status = 'ready'
      this.error = null
    } catch (caught) {
      this.error = caught instanceof Error ? caught.message : String(caught)
      this.status = 'error'
    } finally {
      this.#inFlight = false
    }
  }

  start(): void {
    if (this.#started) return
    this.#started = true
    document.addEventListener('visibilitychange', this.#onVisibility)
    if (document.visibilityState !== 'hidden') this.#resume()
  }

  dispose(): void {
    this.#started = false
    this.#stopTimer()
    document.removeEventListener('visibilitychange', this.#onVisibility)
  }

  #resume(): void {
    void this.refresh()
    const mobile = matchMedia('(max-width: 767px)').matches
    this.#timer = setInterval(() => void this.refresh(), pollIntervalMs(mobile))
  }

  #stopTimer(): void {
    if (this.#timer === null) return
    clearInterval(this.#timer)
    this.#timer = null
  }

  #onVisibility = (): void => {
    if (!this.#started) return
    this.#stopTimer()
    if (document.visibilityState !== 'hidden') this.#resume()
  }
}
