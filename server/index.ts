import { createDb, migrate } from '../lib/db.ts'
import { createServer } from './server.ts'

const db = createDb()
await migrate(db)

const { url } = createServer({
  db,
  port: Number(process.env.PORT) || 3001,
  hostname: process.env.HOST ?? '127.0.0.1',
})
console.log(`Markas listening on ${url}`)
