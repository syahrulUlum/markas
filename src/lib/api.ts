import type { Snapshot } from '../../lib/types.ts'

export async function fetchSnapshot(): Promise<Snapshot> {
  let response: Response
  try {
    response = await fetch('/api/snapshot', { cache: 'no-store', signal: AbortSignal.timeout(15_000) })
  } catch {
    throw new Error('Tidak bisa terhubung ke server.')
  }
  if (!response.ok) throw new Error(`Gagal memuat data (${response.status}).`)
  return (await response.json()) as Snapshot
}
