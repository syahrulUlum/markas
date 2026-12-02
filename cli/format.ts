import { formatJakarta } from '../lib/time.ts'

export function humanTime(iso: string | null): string | null {
  return iso === null ? null : formatJakarta(iso)
}
