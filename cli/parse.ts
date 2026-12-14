export type Flags = Record<string, string | true>

const BOOLEAN_FLAGS = new Set(['json', 'help', 'orchestrator'])

export interface ParsedArgs {
  words: string[]
  flags: Flags
}

export function parseArgs(argv: string[]): ParsedArgs {
  const words: string[] = []
  const flags: Flags = {}

  for (let index = 0; index < argv.length; index++) {
    const token = argv[index]
    if (!token.startsWith('--')) {
      words.push(token)
      continue
    }

    const equals = token.indexOf('=')
    if (equals !== -1) {
      const key = token.slice(2, equals)
      const value = token.slice(equals + 1)
      if (BOOLEAN_FLAGS.has(key)) {
        if (value === 'true') flags[key] = true
        else if (value !== 'false') {
          throw new Error(`--${key} hanya menerima true atau false.`)
        }
        continue
      }
      flags[key] = value
      continue
    }

    const key = token.slice(2)
    if (BOOLEAN_FLAGS.has(key)) {
      flags[key] = true
      continue
    }
    const next = argv[index + 1]
    if (next !== undefined && !next.startsWith('--')) {
      flags[key] = next
      index++
      continue
    }
    flags[key] = true
  }

  return { words, flags }
}

const GLOBAL_FLAGS = new Set(['json', 'help'])

export function assertFlags(flags: Flags, allowed: string[]): void {
  const allowedFlags = new Set([...allowed, ...GLOBAL_FLAGS])
  for (const key of Object.keys(flags)) {
    if (!allowedFlags.has(key)) throw new Error(`Flag tidak dikenal: --${key}`)
  }
}

export function stringFlag(flags: Flags, key: string): string | undefined {
  const value = flags[key]
  if (value === true) throw new Error(`--${key} butuh nilai.`)
  return typeof value === 'string' ? value : undefined
}

export function intFlag(flags: Flags, key: string): number | undefined {
  const value = stringFlag(flags, key)
  if (value === undefined) return undefined
  if (!/^-?\d+$/.test(value)) throw new Error(`--${key} harus berupa angka bulat.`)
  const parsed = Number(value)
  if (!Number.isSafeInteger(parsed)) throw new Error(`--${key} di luar jangkauan.`)
  return parsed
}
