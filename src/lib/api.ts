import type { Snapshot } from '../../lib/types.ts'

export async function fetchSnapshot(signal?: AbortSignal): Promise<Snapshot> {
  let response: Response
  try {
    response = await fetch('/api/snapshot', { cache: 'no-store', signal })
  } catch {
    throw new Error('Tidak bisa terhubung ke server.')
  }
  if (!response.ok) throw new Error(`Gagal memuat data (${response.status}).`)
  return (await response.json()) as Snapshot
}
