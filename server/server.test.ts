import { expect, test } from 'bun:test'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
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
      expect(await (await fetch(`${url}/api/health`)).json()).toMatchObject({ ok: true })
      const response = await fetch(`${url}/api/snapshot`)
      const body = await response.text()
      expect(response.headers.get('cache-control')).toBe('no-store')
      expect(body).toContain('raka')
      expect(body).not.toContain(process.env.TURSO_AUTH_TOKEN ?? '__none__')
      expect(await (await fetch(`${url}/api/nope`)).status).toBe(404)
    } finally {
      server.stop(true)
    }
  })
})

test('serves the dist index with SPA fallback and static assets', async () => {
  await withTestDb(async (db) => {
    const distDir = mkdtempSync(join(tmpdir(), 'ruang-dist-'))
    writeFileSync(join(distDir, 'index.html'), '<html>ruang</html>')
    writeFileSync(join(distDir, 'app.js'), 'console.log("ruang")')
    const { server, url } = createServer({ db, port: 0, distDir })
    try {
      expect(await (await fetch(`${url}/`)).text()).toBe('<html>ruang</html>')
      expect(await (await fetch(`${url}/tugas`)).text()).toBe('<html>ruang</html>')
      const asset = await fetch(`${url}/app.js`)
      expect(asset.status).toBe(200)
      expect(await asset.text()).toBe('console.log("ruang")')
    } finally {
      server.stop(true)
      rmSync(distDir, { recursive: true, force: true })
    }
  })
})
