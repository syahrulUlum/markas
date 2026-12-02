export const PAGES = ['kantor', 'tugas', 'kalender', 'agen', 'aktivitas'] as const

export type Page = (typeof PAGES)[number]

export function pageFromHash(hash: string): Page {
  const name = hash.replace(/^#\/?/, '')
  return (PAGES as readonly string[]).includes(name) ? (name as Page) : 'kantor'
}

export function hashFor(page: Page): string {
  return `#/${page}`
}
