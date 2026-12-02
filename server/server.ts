import { join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Server } from 'bun'
import type { Db } from '../lib/db.ts'
import { getSnapshot } from './snapshot.ts'

const DEFAULT_DIST = fileURLToPath(new URL('../dist', import.meta.url))
const SNAPSHOT_TTL_MS = 2_000

export interface CreateServerOptions {
  db: Db
  port?: number
  distDir?: string
}

export function createServer(options: CreateServerOptions): { server: Server<undefined>; url: string } {
  const { db, port = 3001, distDir = DEFAULT_DIST } = options
  const startedAt = new Date().toISOString()
  const root = distDir === '' ? null : resolve(distDir)
  let cachedSnapshot: { body: string; at: number } | null = null

  async function serveStatic(pathname: string): Promise<Response> {
    if (root === null) return Response.json({ error: 'Not found' }, { status: 404 })

    let decoded: string
    try {
      decoded = decodeURIComponent(pathname)
    } catch {
      return Response.json({ error: 'Not found' }, { status: 404 })
    }

    const requested = resolve(root, `.${decoded}`)
    if (requested !== root && !requested.startsWith(root + sep)) {
      return Response.json({ error: 'Not found' }, { status: 404 })
    }
    if (requested !== root) {
      const file = Bun.file(requested)
      if (await file.exists()) return new Response(file)
    }

    const index = Bun.file(join(root, 'index.html'))
    if (await index.exists()) return new Response(index)
    return Response.json({ error: 'Not found' }, { status: 404 })
  }

  const server = Bun.serve({
    port,
    async fetch(request) {
      const pathname = new URL(request.url).pathname

      if (pathname === '/api/health') {
        return Response.json({ ok: true, version: '2.0.0', startedAt })
      }

      if (pathname === '/api/snapshot') {
        const now = Date.now()
        if (cachedSnapshot === null || now - cachedSnapshot.at >= SNAPSHOT_TTL_MS) {
          cachedSnapshot = { body: JSON.stringify(await getSnapshot(db)), at: now }
        }
        return new Response(cachedSnapshot.body, {
          headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
        })
      }

      if (pathname === '/api' || pathname.startsWith('/api/')) {
        return Response.json({ error: 'Not found' }, { status: 404 })
      }

      if (request.method !== 'GET' && request.method !== 'HEAD') {
        return Response.json({ error: 'Method not allowed' }, { status: 405 })
      }

      return serveStatic(pathname)
    },
  })

  return { server, url: `http://127.0.0.1:${server.port}` }
}
