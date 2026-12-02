const commands = [
  ['bun', '--watch', 'server/index.ts'],
  ['bunx', 'vite'],
]

const children = commands.map((command) =>
  Bun.spawn(command, { stdio: ['inherit', 'inherit', 'inherit'] }),
)

let stopping = false

async function shutdown(code: number): Promise<void> {
  if (stopping) return
  stopping = true

  for (const child of children) {
    if (child.exitCode === null) child.kill()
  }

  await Promise.allSettled(children.map((child) => child.exited))
  process.exit(code)
}

process.on('SIGINT', () => void shutdown(0))
process.on('SIGTERM', () => void shutdown(0))

const firstExit = await Promise.race(children.map((child) => child.exited))
await shutdown(firstExit ?? 0)

export {}
