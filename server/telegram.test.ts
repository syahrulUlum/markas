import { expect, test } from 'bun:test'
import { generateSecretKey, parseSecretKey } from '../lib/crypto.ts'
import { withTestDb } from '../lib/test-db.ts'
import {
  getTelegramConfig,
  listPendingTelegramMessages,
  listRequests,
  queueTelegramMessage,
  setTelegramConfig,
} from '../lib/agent-config.ts'
import { flushTelegramOutbox, handleTelegramUpdates, telegramRequestId } from './telegram.ts'

const key = () => parseSecretKey(generateSecretKey())

test('only allowlisted telegram chats become requests, and replays are ignored', async () => {
  await withTestDb(async (db) => {
    const secretKey = key()
    await setTelegramConfig(db, 'bot-token', '123', secretKey)
    const config = (await getTelegramConfig(db, secretKey))!
    const updates = [
      { update_id: 10, message: { message_id: 1, chat: { id: 123 }, text: 'Carikan data ABC' } },
      { update_id: 11, message: { message_id: 2, chat: { id: 999 }, text: 'abaikan' } },
      { update_id: 12, message: { message_id: 3, chat: { id: 123 }, text: 'Laporan' } },
    ]

    expect(await handleTelegramUpdates(db, secretKey, config, updates)).toBe(13)
    expect((await listRequests(db)).map((request) => request.id)).toEqual([
      telegramRequestId(123, 3),
      telegramRequestId(123, 1),
    ])
    expect((await listRequests(db, 'new')).map((request) => request.id)).toEqual([
      telegramRequestId(123, 1),
      telegramRequestId(123, 3),
    ])
    expect(await getTelegramConfig(db, secretKey)).toMatchObject({ offset: 13 })

    const next = (await getTelegramConfig(db, secretKey))!
    await handleTelegramUpdates(db, secretKey, next, updates)
    expect((await listRequests(db)).length).toBe(2)
  })
})

function fakeFetch(
  status: number,
  calls: string[],
): typeof fetch {
  return (async (input: RequestInfo | URL) => {
    calls.push(String(input))
    return status === 200 ? Response.json({ ok: true }) : new Response('nope', { status })
  }) as typeof fetch
}

test('outbox sends pending messages and retries failures', async () => {
  await withTestDb(async (db) => {
    const secretKey = key()
    await setTelegramConfig(db, 'bot-token', '123', secretKey)
    const config = (await getTelegramConfig(db, secretKey))!
    const controller = new AbortController()
    const calls: string[] = []

    await queueTelegramMessage(db, { chatId: '123', body: 'Selesai' })
    expect(await flushTelegramOutbox(db, config, fakeFetch(200, calls), controller.signal)).toEqual({
      sent: 1,
      failed: 0,
    })
    expect(await listPendingTelegramMessages(db)).toEqual([])
    expect(calls[0]).toContain('/sendMessage')

    const id = await queueTelegramMessage(db, { chatId: '123', body: 'Gagal' })
    for (let attempt = 0; attempt < 5; attempt++) {
      await flushTelegramOutbox(db, config, fakeFetch(500, calls), controller.signal)
    }
    expect(await listPendingTelegramMessages(db)).toEqual([])
    expect(id).toBeString()
  })
})
