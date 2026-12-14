import { migrateLegacyEncrypted } from '../lib/agent-config.ts'
import { createDb, migrate } from '../lib/db.ts'
import { loadServerSecretKey } from '../lib/secret-key.ts'
import { createServer } from './server.ts'
import { startTelegramWorkers } from './telegram.ts'

const db = createDb()
await migrate(db)

let secretKey: Buffer | undefined
const loaded = loadServerSecretKey()
if (loaded.warning) console.warn(loaded.warning)
if (loaded.key) {
  try {
    await migrateLegacyEncrypted(db, loaded.key)
    secretKey = loaded.key
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error)
    console.error(
      `MARKAS_SECRET_KEY cannot decrypt existing private data (${detail}): private agent API and Telegram are disabled.`,
    )
  }
}

const { url } = createServer({
  db,
  secretKey,
  port: Number(process.env.PORT) || 3001,
  hostname: process.env.HOST ?? '127.0.0.1',
})

const worker = secretKey ? startTelegramWorkers(db, secretKey) : null
console.log(`Markas listening on ${url}`)

function shutdown(): void {
  worker?.stop()
  process.exit(0)
}

process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
