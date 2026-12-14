import { parseSecretKey } from '../lib/crypto.ts'
import { createDb, migrate } from '../lib/db.ts'
import { createServer } from './server.ts'
import { startTelegramWorkers } from './telegram.ts'

const db = createDb()
await migrate(db)

let secretKey: Buffer | undefined
try {
  secretKey = parseSecretKey()
} catch {
  console.warn('MARKAS_SECRET_KEY is not set: private agent API and Telegram are disabled.')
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
