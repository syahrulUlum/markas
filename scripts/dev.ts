const port = Number(process.env.PORT) || 3001
const health = `http://127.0.0.1:${port}/api/health`

async function apiListening(): Promise<boolean> {
  try {
    const response = await fetch(health, { signal: AbortSignal.timeout(1000) })
    return response.ok
  } catch {
    return false
  }
}

if (await apiListening()) {
  console.error(
    `Port ${port} sudah dipakai oleh server Markas yang sedang berjalan. Hentikan proses itu dulu, atau buka UI yang sudah ada di http://localhost:5173.`,
  )
  process.exit(1)
}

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

async function apiReady(): Promise<boolean> {
  const deadline = Date.now() + 10_000
  while (Date.now() < deadline) {
    if (stopping) return false
    try {
      if ((await fetch(health)).ok) return true
    } catch {
      // Server is still starting.
    }
    await Bun.sleep(250)
  }
  return false
}

process.on('SIGINT', () => void shutdown(0))
process.on('SIGTERM', () => void shutdown(0))

const earlyExit = Promise.race(children.map((child) => child.exited))
const ready = await Promise.race([apiReady(), earlyExit.then(() => false)])

if (!ready) {
  console.error(
    `API belum siap di ${health}. Pastikan .env berisi TURSO_DATABASE_URL (salin dari .env.example), lalu jalankan ulang bun run dev.`,
  )
  await shutdown(1)
}

await shutdown((await earlyExit) ?? 0)

export {}
