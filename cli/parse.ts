export type Flags = Record<string, string | true>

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
      flags[token.slice(2, equals)] = token.slice(equals + 1)
      continue
    }

    const next = argv[index + 1]
    if (next !== undefined && !next.startsWith('--')) {
      flags[token.slice(2)] = next
      index++
      continue
    }
    flags[token.slice(2)] = true
  }

  return { words, flags }
}

export function stringFlag(flags: Flags, key: string): string | undefined {
  const value = flags[key]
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
