import { expect, test } from 'bun:test'
import { generateSecretKey, parseSecretKey } from './crypto.ts'
import { withTestDb, withTestPrivateDb } from './test-db.ts'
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
  await withTestPrivateDb(async (db) => {
    const secretKey = key()
    const settings = { profile: { style: 'tegas' }, integrations: { gemini: { voice: 'Kore' } } }
    await setAgentSettings(db, 'agent-1', settings, secretKey)
    expect(await getAgentSettings(db, 'agent-1', secretKey)).toEqual(settings)
    await expect(getAgentSettings(db, 'agent-1', key())).rejects.toThrow()
    expect(await getAgentSettings(db, 'missing', secretKey)).toBeNull()
  })
})

test('settings must be an object and secrets are listable without values', async () => {
  await withTestPrivateDb(async (db) => {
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

test('agent tokens resolve to one board agent and rotate', async () => {
  await withTestDb(async (boardDb) => {
    await withTestPrivateDb(async (privateDb) => {
      const agent = await registerAgent(boardDb, { name: 'raka' })
      expect(await agentHasToken(privateDb, agent.id)).toBe(false)
      const first = await issueAgentToken(privateDb, agent.id)
      expect(await agentHasToken(privateDb, agent.id)).toBe(true)
      expect((await findAgentByToken(boardDb, privateDb, first))?.name).toBe('raka')
      expect(await findAgentByToken(boardDb, privateDb, 'wrong')).toBeUndefined()

      const second = await issueAgentToken(privateDb, agent.id)
      expect(await findAgentByToken(boardDb, privateDb, first)).toBeUndefined()
      expect((await findAgentByToken(boardDb, privateDb, second))?.name).toBe('raka')
    })
  })
})

test('app config encrypts secrets and stores telegram offset', async () => {
  await withTestPrivateDb(async (db) => {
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
  await withTestPrivateDb(async (db) => {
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
  await withTestPrivateDb(async (db) => {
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
  await withTestPrivateDb(async (db) => {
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

test('telegram outbox sends or fails after attempts', async () => {
  await withTestPrivateDb(async (db) => {
    const first = await queueTelegramMessage(db, { chatId: '123', body: 'Selesai' })
    await markTelegramSent(db, first)
    expect(await listPendingTelegramMessages(db)).toEqual([])

    const second = await queueTelegramMessage(db, { chatId: '123', body: 'Gagal' })
    for (let attempt = 0; attempt < 5; attempt++) await markTelegramAttempt(db, second)
    expect(await listPendingTelegramMessages(db)).toEqual([])
  })
})
