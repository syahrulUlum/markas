import type { Snapshot } from '../../lib/types.ts'

export async function fetchSnapshot(signal?: AbortSignal): Promise<Snapshot> {
  const response = await fetch('/api/snapshot', { cache: 'no-store', signal })
  if (!response.ok) throw new Error(`Snapshot request failed (${response.status})`)
  return (await response.json()) as Snapshot
}
