import { expect, test } from 'bun:test'
import { registerAgent } from '../lib/agents.ts'
import {
  createRequest,
  issueAgentToken,
  setAgentSecret,
  setTelegramConfig,
} from '../lib/agent-config.ts'
import { generateSecretKey, parseSecretKey } from '../lib/crypto.ts'
import { withTestDb } from '../lib/test-db.ts'
import { createServer } from './server.ts'

async function call(
  url: string,
  path: string,
  options: { token?: string; method?: string; body?: unknown } = {},
): Promise<{ status: number; body: unknown }> {
  const headers: Record<string, string> = {}
  if (options.token) headers.authorization = `Bearer ${options.token}`
  if (options.body !== undefined) headers['content-type'] = 'application/json'
  const response = await fetch(`${url}${path}`, {
    method: options.method ?? 'GET',
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  })
  const text = await response.text()
  return { status: response.status, body: text === '' ? null : JSON.parse(text) }
}

test('private API isolates settings and secrets per agent token', async () => {
  await withTestDb(async (db) => {
      const secretKey = parseSecretKey(generateSecretKey())
      const raka = await registerAgent(db, { name: 'raka' })
      const sekar = await registerAgent(db, { name: 'sekar' })
      const rakaToken = await issueAgentToken(db, raka.id)
      const sekarToken = await issueAgentToken(db, sekar.id)
      const { server, url } = createServer({
        db,
        secretKey,
        port: 0,
        distDir: '',
      })

      try {
        expect((await call(url, '/api/me')).status).toBe(401)
        expect((await call(url, '/api/me', { token: 'wrong' })).status).toBe(401)
        expect(await call(url, '/api/me', { token: rakaToken })).toMatchObject({
          status: 200,
          body: { agent: { name: 'raka' } },
        })

        const settings = { profile: { style: 'tegas' }, integrations: { tts: { voice: 'Kore' } } }
        expect(
          await call(url, '/api/me/settings', { token: rakaToken, method: 'PUT', body: { settings } }),
        ).toMatchObject({ status: 200 })
        expect(await call(url, '/api/me/settings', { token: rakaToken })).toMatchObject({
          status: 200,
          body: { settings },
        })
        expect(await call(url, '/api/me/settings', { token: sekarToken })).toMatchObject({
          status: 200,
          body: { settings: {} },
        })

        await setAgentSecret(db, raka.id, 'gemini_key', 'super-secret', 'api_key', secretKey)
        expect(await call(url, '/api/me/secrets', { token: rakaToken })).toMatchObject({
          status: 200,
          body: {
            secrets: [{ name: 'gemini_key', type: 'api_key', updatedAt: expect.any(String) }],
          },
        })
        expect(await call(url, '/api/me/secrets', { token: sekarToken })).toMatchObject({
          status: 200,
          body: { secrets: [] },
        })
        expect(
          await call(url, '/api/me/secrets/gemini_key/reveal', { token: rakaToken, method: 'POST' }),
        ).toMatchObject({ status: 200, body: { value: 'super-secret' } })
        expect(
          await call(url, '/api/me/secrets/gemini_key/reveal', { token: sekarToken, method: 'POST' }),
        ).toMatchObject({ status: 404 })

        const snapshot = await (await fetch(`${url}/api/snapshot`)).text()
        expect(snapshot).not.toContain('super-secret')
        expect(snapshot).not.toContain('Kore')
      } finally {
        server.stop(true)
      }
  })
})

test('private API maps input validation errors to 4xx instead of 500', async () => {
  await withTestDb(async (db) => {
    const secretKey = parseSecretKey(generateSecretKey())
    const boss = await registerAgent(db, { name: 'bos', orchestrator: true })
    const raka = await registerAgent(db, { name: 'raka' })
    const bossToken = await issueAgentToken(db, boss.id)
    const rakaToken = await issueAgentToken(db, raka.id)
    const { server, url } = createServer({ db, secretKey, port: 0, distDir: '' })
    try {
      expect(
        (
          await call(url, '/api/me/secrets/Bad%20Name', {
            token: rakaToken,
            method: 'PUT',
            body: { value: 'x' },
          })
        ).status,
      ).toBe(400)
      expect(
        (
          await call(url, '/api/me/secrets/ok', {
            token: rakaToken,
            method: 'PUT',
            body: { value: 'x', type: 'Bad Type' },
          })
        ).status,
      ).toBe(400)
      expect(
        (
          await call(url, '/api/me/secrets/ok', {
            token: rakaToken,
            method: 'PUT',
            body: { value: 'x'.repeat(17 * 1024) },
          })
        ).status,
      ).toBe(413)
      expect(
        (
          await call(url, '/api/me/settings', {
            token: rakaToken,
            method: 'PUT',
            body: { settings: { blob: 'x'.repeat(33 * 1024) } },
          })
        ).status,
      ).toBe(413)
      expect(
        (
          await call(url, '/api/messages', {
            token: bossToken,
            method: 'POST',
            body: { to: 'raka', body: 'x'.repeat(17 * 1024) },
          })
        ).status,
      ).toBe(413)
      expect(
        (
          await call(url, '/api/me/secrets/%E0%A4%A', {
            token: rakaToken,
            method: 'DELETE',
          })
        ).status,
      ).toBe(400)
    } finally {
      server.stop(true)
    }
  })
})

test('orchestrator own endpoints and agent messages', async () => {
  await withTestDb(async (db) => {
      const secretKey = parseSecretKey(generateSecretKey())
      const boss = await registerAgent(db, { name: 'bos', orchestrator: true })
      const raka = await registerAgent(db, { name: 'raka' })
      const bossToken = await issueAgentToken(db, boss.id)
      const rakaToken = await issueAgentToken(db, raka.id)
      await setTelegramConfig(db, 'bot-token', '123', secretKey)
      await createRequest(db, {
        id: 'tg-123-1',
        chatId: '123',
        messageId: '1',
        body: 'Carikan data ABC',
      })
      const { server, url } = createServer({
        db,
        secretKey,
        port: 0,
        distDir: '',
      })

      try {
        expect(await call(url, '/api/requests', { token: rakaToken })).toMatchObject({ status: 403 })
        expect(await call(url, '/api/requests', { token: bossToken })).toMatchObject({
          status: 200,
          body: { requests: [{ id: 'tg-123-1', status: 'new' }] },
        })
        expect(
          await call(url, '/api/requests/tg-123-1/status', {
            token: bossToken,
            method: 'POST',
            body: { status: 'processing' },
          }),
        ).toMatchObject({ status: 200 })

        expect(
          await call(url, '/api/messages', {
            token: bossToken,
            method: 'POST',
            body: { to: 'raka', body: 'Kirim data ABC', requestId: 'tg-123-1' },
          }),
        ).toMatchObject({ status: 201 })
        expect(await call(url, '/api/me/messages?status=new', { token: rakaToken })).toMatchObject({
          status: 200,
          body: { messages: [{ body: 'Kirim data ABC', fromAgent: boss.id, fromName: 'bos' }] },
        })
        expect(await call(url, '/api/me/messages?status=new', { token: bossToken })).toMatchObject({
          status: 200,
          body: { messages: [] },
        })

        expect(
          await call(url, '/api/telegram/send', {
            token: rakaToken,
            method: 'POST',
            body: { body: 'halo' },
          }),
        ).toMatchObject({ status: 403 })
        expect(
          await call(url, '/api/telegram/send', {
            token: bossToken,
            method: 'POST',
            body: { body: 'Data ABC sudah terkumpul', requestId: 'tg-123-1' },
          }),
        ).toMatchObject({ status: 201 })
      } finally {
        server.stop(true)
      }
  })
})
