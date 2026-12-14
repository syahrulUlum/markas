import { join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Server } from 'bun'
import type { Db } from '../lib/db.ts'
import { getSnapshot } from './snapshot.ts'
import { handlePrivateApi, isPrivateApiPath } from './private-api.ts'

const DEFAULT_DIST = fileURLToPath(new URL('../dist', import.meta.url))
const SNAPSHOT_TTL_MS = 2_000
const VERSION = '0.1.0'
const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost'])

export interface CreateServerOptions {
  db: Db
  secretKey?: Buffer
  port?: number
  distDir?: string
  hostname?: string
}

export function createServer(options: CreateServerOptions): { server: Server<undefined>; url: string } {
  const { db, port = 3001, distDir = DEFAULT_DIST, hostname = '127.0.0.1' } = options
  const secretKey = options.secretKey
  const startedAt = new Date().toISOString()
  const root = distDir === '' ? null : resolve(distDir)
  const assetsRoot = root === null ? null : resolve(root, 'assets')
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
      if (await file.exists()) {
        const headers =
          assetsRoot !== null && requested.startsWith(assetsRoot + sep)
            ? { 'Cache-Control': 'public, max-age=31536000, immutable' }
            : undefined
        return new Response(file, headers === undefined ? undefined : { headers })
      }
      if (/\.[a-z0-9]+$/i.test(decoded)) {
        return Response.json({ error: 'Not found' }, { status: 404 })
      }
    }

    const index = Bun.file(join(root, 'index.html'))
    if (await index.exists()) {
      return new Response(index, { headers: { 'Cache-Control': 'no-cache' } })
    }
    return Response.json({ error: 'Not found' }, { status: 404 })
  }

  const server = Bun.serve({
    port,
    hostname,
    async fetch(request) {
      const pathname = new URL(request.url).pathname

      if (pathname === '/api' || pathname.startsWith('/api/')) {
        if (isPrivateApiPath(pathname)) {
          if (!secretKey) {
            return Response.json(
              { error: 'MARKAS_SECRET_KEY is not set on the server' },
              { status: 503, headers: { 'Cache-Control': 'no-store' } },
            )
          }
          return (
            (await handlePrivateApi(request, pathname, db, secretKey)) ??
            Response.json({ error: 'Not found' }, { status: 404 })
          )
        }

        if (request.method !== 'GET') {
          return Response.json({ error: 'Method not allowed' }, { status: 405 })
        }

        if (pathname === '/api/health') {
          return Response.json({ ok: true, version: VERSION, startedAt })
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

        return Response.json({ error: 'Not found' }, { status: 404 })
      }

      if (request.method !== 'GET' && request.method !== 'HEAD') {
        return Response.json({ error: 'Method not allowed' }, { status: 405 })
      }

      return serveStatic(pathname)
    },
  })

  const urlHost = LOOPBACK_HOSTS.has(hostname) ? '127.0.0.1' : hostname.includes(':') ? `[${hostname}]` : hostname
  return { server, url: `http://${urlHost}:${server.port}` }
}
