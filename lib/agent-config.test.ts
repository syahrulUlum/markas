import { expect, test } from 'bun:test'
import { encryptSecret, generateSecretKey, parseSecretKey } from './crypto.ts'
import { withTestDb } from './test-db.ts'
import { registerAgent } from './agents.ts'
import {
  agentHasToken,
  createRequest,
  deleteAgentSecret,
  findAgentByToken,
  getAgentSecret,
  getAgentSettings,
  getAppConfig,
  getTelegramChatId,
  getTelegramConfig,
  issueAgentToken,
  listAgentMessages,
  listAgentSecrets,
  listPendingTelegramMessages,
  listRequests,
  markAgentMessageRead,
  migrateLegacyEncrypted,
  markTelegramAttempt,
  markTelegramSent,
  queueTelegramMessage,
  sendAgentMessage,
  setAgentSecret,
  setAgentSettings,
  setAppConfig,
  setRequestStatus,
  setTelegramConfig,
  setTelegramOffset,
} from './agent-config.ts'

const key = () => parseSecretKey(generateSecretKey())

test('settings round-trip encrypted and fail with a different key', async () => {
  await withTestDb(async (db) => {
    const secretKey = key()
    const settings = { profile: { style: 'tegas' }, integrations: { gemini: { voice: 'Kore' } } }
    await setAgentSettings(db, 'agent-1', settings, secretKey)
    expect(await getAgentSettings(db, 'agent-1', secretKey)).toEqual(settings)
    await expect(getAgentSettings(db, 'agent-1', key())).rejects.toThrow()
    expect(await getAgentSettings(db, 'missing', secretKey)).toBeNull()
  })
})

test('settings must be an object and secrets are listable without values', async () => {
  await withTestDb(async (db) => {
    const secretKey = key()
    await expect(setAgentSettings(db, 'a', [], secretKey)).rejects.toThrow('JSON object')
    await setAgentSecret(db, 'a', 'gemini_api_key', 'super-secret', 'api_key', secretKey)
    expect(await getAgentSecret(db, 'a', 'gemini_api_key', secretKey)).toBe('super-secret')
    expect(await listAgentSecrets(db, 'a')).toEqual([
      { name: 'gemini_api_key', type: 'api_key', updatedAt: expect.any(String) },
    ])
    await expect(
      setAgentSecret(db, 'a', 'Bad Name', 'x', 'api_key', secretKey),
    ).rejects.toThrow('Invalid name')
    await expect(setAgentSecret(db, 'a', 'ok', '', 'api_key', secretKey)).rejects.toThrow(
      'Secret value is required',
    )
    expect(await deleteAgentSecret(db, 'a', 'gemini_api_key')).toBe(true)
    expect(await getAgentSecret(db, 'a', 'gemini_api_key', secretKey)).toBeNull()
  })
})

test('agent tokens resolve to one agent and rotate', async () => {
  await withTestDb(async (db) => {
    const agent = await registerAgent(db, { name: 'raka' })
    expect(await agentHasToken(db, agent.id)).toBe(false)
    const first = await issueAgentToken(db, agent.id)
    expect(await agentHasToken(db, agent.id)).toBe(true)
    expect((await findAgentByToken(db, first))?.name).toBe('raka')
    expect(await findAgentByToken(db, 'wrong')).toBeUndefined()

    const second = await issueAgentToken(db, agent.id)
    expect(await findAgentByToken(db, first)).toBeUndefined()
    expect((await findAgentByToken(db, second))?.name).toBe('raka')
  })
})

test('app config encrypts secrets and stores telegram offset', async () => {
  await withTestDb(async (db) => {
    const secretKey = key()
    await setAppConfig(db, 'telegram_bot_token', 'bot-token', true, secretKey)
    await setTelegramConfig(db, 'bot-token', '123', secretKey)
    await setTelegramOffset(db, 42, secretKey)
    expect(await getAppConfig(db, 'telegram_bot_token', secretKey)).toBe('bot-token')
    expect(await getTelegramConfig(db, secretKey)).toEqual({
      token: 'bot-token',
      chatId: '123',
      offset: 42,
    })
    await expect(getTelegramConfig(db, key())).rejects.toThrow()
  })
})

test('telegram env credentials override the database config', async () => {
  await withTestDb(async (db) => {
    const secretKey = key()
    await setTelegramConfig(db, 'db-token', '123', secretKey)
    await setTelegramOffset(db, 7, secretKey)

    expect(await getTelegramConfig(db, secretKey, {})).toEqual({
      token: 'db-token',
      chatId: '123',
      offset: 7,
    })
    expect(
      await getTelegramConfig(db, secretKey, {
        TELEGRAM_BOT_TOKEN: 'env-token',
        TELEGRAM_CHAT_ID: '999',
      }),
    ).toEqual({ token: 'env-token', chatId: '999', offset: 7 })
    expect(await getTelegramChatId(db, secretKey, { TELEGRAM_CHAT_ID: '999' })).toBe('999')
    expect(await getTelegramChatId(db, secretKey, {})).toBe('123')
  })
})

test('requests are deduplicated and statuses validate', async () => {
  await withTestDb(async (db) => {
    const input = {
      id: 'tg-123-9',
      source: 'telegram',
      chatId: '123',
      messageId: '9',
      body: 'Carikan data ABC',
    }
    expect(await createRequest(db, input)).toBe(true)
    expect(await createRequest(db, input)).toBe(false)
    expect((await listRequests(db)).map((request) => request.id)).toEqual(['tg-123-9'])
    expect(await setRequestStatus(db, 'tg-123-9', 'processing')).toBe(true)
    expect((await listRequests(db, 'processing')).length).toBe(1)
    await expect(setRequestStatus(db, 'tg-123-9', 'bogus' as never)).rejects.toThrow(
      'Invalid request status',
    )
  })
})

test('messages are scoped to the recipient and can be read', async () => {
  await withTestDb(async (db) => {
    const message = await sendAgentMessage(db, {
      fromAgent: 'bos',
      toAgent: 'raka',
      body: 'Kirim data ABC',
    })
    expect(await listAgentMessages(db, 'sekar')).toEqual([])
    expect((await listAgentMessages(db, 'raka', 'new')).map((entry) => entry.id)).toEqual([
      message.id,
    ])
    expect(await markAgentMessageRead(db, 'sekar', message.id)).toBe(false)
    expect(await markAgentMessageRead(db, 'raka', message.id)).toBe(true)
    expect((await listAgentMessages(db, 'raka', 'new')).length).toBe(0)
  })
})

test('moving ciphertext to another agent does not reveal it', async () => {
  await withTestDb(async (db) => {
    const secretKey = key()
    await setAgentSecret(db, 'agent-a', 'gemini_key', 'super-secret', 'api_key', secretKey)
    await db.execute({
      sql: "UPDATE agent_secrets SET agent_id = 'agent-b' WHERE agent_id = 'agent-a' AND name = 'gemini_key'",
      args: [],
    })
    await expect(getAgentSecret(db, 'agent-b', 'gemini_key', secretKey)).rejects.toThrow()
    await setAgentSettings(db, 'agent-a', { profile: 'rahasia' }, secretKey)
    await db.execute({
      sql: "UPDATE agent_settings SET agent_id = 'agent-b' WHERE agent_id = 'agent-a'",
      args: [],
    })
    await expect(getAgentSettings(db, 'agent-b', secretKey)).rejects.toThrow()
  })
})

test('legacy v1 rows are re-encrypted under their owner on startup migration', async () => {
  await withTestDb(async (db) => {
    const secretKey = key()
    const legacySecret = encryptSecret('lama-secret', secretKey)
    const legacySettings = encryptSecret(JSON.stringify({ style: 'lama' }), secretKey)
    const legacyToken = encryptSecret('bot-token', secretKey)
    await db.execute({
      sql: "INSERT INTO agent_secrets (agent_id, name, type, ciphertext, updated_at) VALUES ('agent-a', 'k', 'api_key', ?, '2026-01-01T00:00:00.000Z')",
      args: [legacySecret],
    })
    await db.execute({
      sql: "INSERT INTO agent_settings (agent_id, ciphertext, updated_at) VALUES ('agent-a', ?, '2026-01-01T00:00:00.000Z')",
      args: [legacySettings],
    })
    await db.execute({
      sql: "INSERT INTO app_config (key, value, secret, updated_at) VALUES ('telegram_bot_token', ?, 1, '2026-01-01T00:00:00.000Z')",
      args: [legacyToken],
    })

    expect(await migrateLegacyEncrypted(db, secretKey)).toBe(3)
    expect(await getAgentSecret(db, 'agent-a', 'k', secretKey)).toBe('lama-secret')
    expect(await getAgentSettings(db, 'agent-a', secretKey)).toEqual({ style: 'lama' })
    expect(await getAppConfig(db, 'telegram_bot_token', secretKey)).toBe('bot-token')
    expect(await migrateLegacyEncrypted(db, secretKey)).toBe(0)
    await expect(migrateLegacyEncrypted(db, key())).rejects.toThrow()

    const stored = await db.execute("SELECT ciphertext FROM agent_secrets WHERE agent_id = 'agent-a' AND name = 'k'")
    expect(String(stored.rows[0].ciphertext).startsWith('v2.')).toBe(true)
    await db.execute({ sql: "UPDATE agent_secrets SET agent_id = 'agent-b' WHERE agent_id = 'agent-a'", args: [] })
    await expect(getAgentSecret(db, 'agent-b', 'k', secretKey)).rejects.toThrow()
  })
})

test('profiles >100 rows show newest without status and oldest queue with status', async () => {
  await withTestDb(async (db) => {
    const base = Date.parse('2026-01-01T00:00:00.000Z')
    const requestStatements = Array.from({ length: 101 }, (_, index) => ({
      sql: `INSERT INTO requests (id, source, body, status, created_at, updated_at)
            VALUES (?, 'telegram', 'isi', 'new', ?, ?)`,
      args: [
        `r-${String(index).padStart(3, '0')}`,
        new Date(base + index * 1000).toISOString(),
        new Date(base + index * 1000).toISOString(),
      ],
    }))
    const messageStatements = Array.from({ length: 101 }, (_, index) => ({
      sql: `INSERT INTO agent_messages (id, to_agent, body, status, created_at)
            VALUES (?, 'raka', 'isi', 'new', ?)`,
      args: [
        `m-${String(index).padStart(3, '0')}`,
        new Date(base + index * 1000).toISOString(),
      ],
    }))
    await db.batch([...requestStatements, ...messageStatements], 'write')

    const requests = await listRequests(db)
    expect(requests).toHaveLength(100)
    expect(requests[0].id).toBe('r-100')
    expect((await listRequests(db, 'new'))[0].id).toBe('r-000')
    expect(await markAgentMessageRead(db, 'raka', 'm-000')).toBe(true)
    expect((await listAgentMessages(db, 'raka', 'new')).some((m) => m.id === 'm-100')).toBe(true)

    const messages = await listAgentMessages(db, 'raka')
    expect(messages).toHaveLength(100)
    expect(messages[0].id).toBe('m-100')
    expect((await listAgentMessages(db, 'raka', 'new'))[0].id).toBe('m-001')
  })
})

test('telegram outbox sends or fails after attempts', async () => {
  await withTestDb(async (db) => {
    const first = await queueTelegramMessage(db, { chatId: '123', body: 'Selesai' })
    await markTelegramSent(db, first)
    expect(await listPendingTelegramMessages(db)).toEqual([])

    const second = await queueTelegramMessage(db, { chatId: '123', body: 'Gagal' })
    for (let attempt = 0; attempt < 5; attempt++) await markTelegramAttempt(db, second)
    expect(await listPendingTelegramMessages(db)).toEqual([])
  })
})
