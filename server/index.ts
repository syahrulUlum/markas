import { createDb, migrate } from '../lib/db.ts'
import { createServer } from './server.ts'

const db = createDb()
await migrate(db)

const { url } = createServer({ db, port: Number(process.env.PORT) || 3001 })
console.log(`Ruang listening on ${url}`)
