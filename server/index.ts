import { parseSecretKey } from '../lib/crypto.ts'
import {
  createDb,
  createPrivateDb,
  hasSeparatePrivateDb,
  migrate,
  migratePrivate,
} from '../lib/db.ts'
import { createServer } from './server.ts'
import { startTelegramWorkers } from './telegram.ts'

const db = createDb()
const privateDb = createPrivateDb()
await migrate(db)
await migratePrivate(privateDb)

if (!hasSeparatePrivateDb()) {
  console.warn(
    'MARKAS_PRIVATE_DATABASE_URL is not set: private data shares the board database. Agents with the board token can read or tamper with those rows. Use a separate Turso database for isolation.',
  )
}

let secretKey: Buffer | undefined
try {
  secretKey = parseSecretKey()
} catch {
  console.warn('MARKAS_SECRET_KEY is not set: private agent API and Telegram are disabled.')
}

const { url } = createServer({
  db,
  privateDb,
  secretKey,
  port: Number(process.env.PORT) || 3001,
  hostname: process.env.HOST ?? '127.0.0.1',
})

const worker = secretKey ? startTelegramWorkers(privateDb, secretKey) : null
console.log(`Markas listening on ${url}`)

function shutdown(): void {
  worker?.stop()
  process.exit(0)
}

process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
