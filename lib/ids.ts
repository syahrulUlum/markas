export function newId(): string {
  return crypto.randomUUID().replaceAll('-', '').slice(0, 10)
}

export function resolveOne<T extends { id: string }>(items: T[], ref: string, label: string): T {
  const needle = ref.trim().toLowerCase()
  const exact = items.find((item) => item.id === needle)
  if (exact) return exact

  const matches = needle ? items.filter((item) => item.id.startsWith(needle)) : []
  if (matches.length === 1) return matches[0]
  if (matches.length > 1) throw new Error(`Ambiguous ${label}: ${ref}`)
  throw new Error(`Unknown ${label}: ${ref}`)
}
