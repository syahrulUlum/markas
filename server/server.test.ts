import { expect, test } from 'bun:test'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer } from './server.ts'
import { withTestDb } from '../lib/test-db.ts'
import { registerAgent } from '../lib/agents.ts'

test('serves health and snapshot without secrets', async () => {
  await withTestDb(async (db) => {
    await registerAgent(db, { name: 'raka' })
    const { server, url } = createServer({ db, port: 0, distDir: '' })
    try {
      expect(server.hostname).toBe('127.0.0.1')
      expect(url).toBe(`http://127.0.0.1:${server.port}`)
      const pkg = (await Bun.file(new URL('../package.json', import.meta.url)).json()) as {
        version: string
      }
      expect(await (await fetch(`${url}/api/health`)).json()).toMatchObject({
        ok: true,
        version: pkg.version,
      })
      const response = await fetch(`${url}/api/snapshot`)
      const body = await response.text()
      expect(response.headers.get('cache-control')).toBe('no-store')
      expect(body).toContain('raka')
      expect(body).not.toContain(process.env.TURSO_AUTH_TOKEN ?? '__none__')
      expect(await (await fetch(`${url}/api/nope`)).status).toBe(404)
      expect((await fetch(`${url}/api/snapshot`, { method: 'POST' })).status).toBe(405)
      expect((await fetch(`${url}/api/health`, { method: 'PUT' })).status).toBe(405)
    } finally {
      server.stop(true)
    }
  })
})

test('serves the dist index with SPA fallback and static assets', async () => {
  await withTestDb(async (db) => {
    const root = mkdtempSync(join(tmpdir(), 'markas-dist-'))
    const distDir = join(root, 'dist')
    mkdirSync(distDir)
    mkdirSync(join(distDir, 'assets'))
    writeFileSync(join(distDir, 'index.html'), '<html>markas</html>')
    writeFileSync(join(distDir, 'app.js'), 'console.log("markas")')
    writeFileSync(join(distDir, 'assets', 'chunk-abc.js'), 'console.log("chunk")')
    writeFileSync(join(root, 'secret.txt'), 'TOPSECRET')
    const { server, url } = createServer({ db, port: 0, distDir })
    try {
      expect(await (await fetch(`${url}/`)).text()).toBe('<html>markas</html>')
      expect(await (await fetch(`${url}/tugas`)).text()).toBe('<html>markas</html>')
      const asset = await fetch(`${url}/app.js`)
      expect(asset.status).toBe(200)
      expect(asset.headers.get('content-type')).toContain('javascript')
      expect(await asset.text()).toBe('console.log("markas")')

      const chunk = await fetch(`${url}/assets/chunk-abc.js`)
      expect(chunk.headers.get('cache-control')).toContain('immutable')
      expect(await chunk.text()).toBe('console.log("chunk")')

      const escaped = await fetch(`${url}/assets/%2e%2e%2fapp.js`)
      expect(await escaped.text()).toBe('console.log("markas")')
      expect(escaped.headers.get('cache-control') ?? '').not.toContain('immutable')
      const indexEscape = await fetch(`${url}/assets/%2e%2e%2findex.html`)
      expect(indexEscape.headers.get('cache-control') ?? '').not.toContain('immutable')

      const missAsset = await fetch(`${url}/missing.js`)
      expect(missAsset.status).toBe(404)
      expect(await (await fetch(`${url}/missing`)).text()).toBe('<html>markas</html>')
      expect((await fetch(`${url}/`)).headers.get('cache-control')).toBe('no-cache')

      const traversal = await fetch(`${url}/%2e%2e%2fsecret.txt`)
      expect(traversal.status).toBe(404)
      expect(await traversal.text()).not.toContain('TOPSECRET')
    } finally {
      server.stop(true)
      rmSync(root, { recursive: true, force: true })
    }
  })
})
