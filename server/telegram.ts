import type { Db } from '../lib/db.ts'
import {
  createRequest,
  getTelegramConfig,
  listPendingTelegramMessages,
  markTelegramAttempt,
  markTelegramSent,
  setTelegramOffset,
  type TelegramConfig,
} from '../lib/agent-config.ts'

type FetchLike = typeof fetch

interface TelegramUpdate {
  update_id: number
  message?: {
    message_id: number
    chat: { id: number | string }
    text?: string
  }
}

interface TelegramResult {
  ok: boolean
  result?: unknown
}

const POLL_TIMEOUT_SECONDS = 20
const OUTBOX_INTERVAL_MS = 2000
const CONFIG_RETRY_MS = 10_000

export function telegramRequestId(chatId: string | number, messageId: string | number): string {
  return `tg-${chatId}-${messageId}`
}

function asUpdates(value: unknown): TelegramUpdate[] {
  if (!Array.isArray(value)) return []
  return value as TelegramUpdate[]
}

async function getUpdates(config: TelegramConfig, fetchImpl: FetchLike, signal: AbortSignal): Promise<TelegramUpdate[]> {
  const response = await fetchImpl(
    `https://api.telegram.org/bot${config.token}/getUpdates?offset=${config.offset}&timeout=${POLL_TIMEOUT_SECONDS}`,
    { signal },
  )
  if (!response.ok) throw new Error(`getUpdates failed (${response.status})`)
  const data = (await response.json()) as TelegramResult
  if (!data.ok) throw new Error('getUpdates was not ok')
  return asUpdates(data.result)
}

async function sendMessage(
  config: TelegramConfig,
  chatId: string,
  text: string,
  fetchImpl: FetchLike,
  signal: AbortSignal,
): Promise<void> {
  const response = await fetchImpl(`https://api.telegram.org/bot${config.token}/sendMessage`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ chat_id: chatId, text }),
    signal,
  })
  if (!response.ok) throw new Error(`sendMessage failed (${response.status})`)
  const data = (await response.json()) as TelegramResult
  if (!data.ok) throw new Error('sendMessage was not ok')
}

export async function handleTelegramUpdates(
  db: Db,
  key: Buffer,
  config: TelegramConfig,
  updates: TelegramUpdate[],
): Promise<number> {
  let offset = config.offset
  for (const update of updates) {
    offset = Math.max(offset, update.update_id + 1)
    const message = update.message
    if (!message?.text) continue
    if (String(message.chat.id) !== String(config.chatId)) continue
    await createRequest(db, {
      id: telegramRequestId(message.chat.id, message.message_id),
      source: 'telegram',
      chatId: String(message.chat.id),
      messageId: String(message.message_id),
      body: message.text,
    })
  }
  if (offset !== config.offset) await setTelegramOffset(db, offset, key)
  return offset
}

export async function flushTelegramOutbox(
  db: Db,
  config: TelegramConfig,
  fetchImpl: FetchLike,
  signal: AbortSignal,
): Promise<{ sent: number; failed: number }> {
  const pending = await listPendingTelegramMessages(db)
  let sent = 0
  let failed = 0
  for (const message of pending) {
    try {
      await sendMessage(config, message.chatId, message.body, fetchImpl, signal)
      await markTelegramSent(db, message.id)
      sent++
    } catch {
      await markTelegramAttempt(db, message.id)
      failed++
    }
  }
  return { sent, failed }
}

export interface TelegramWorker {
  stop(): void
}

export function startTelegramWorkers(
  db: Db,
  key: Buffer,
  fetchImpl: FetchLike = fetch,
): TelegramWorker {
  const controller = new AbortController()
  let stopped = false
  let pollTimer: ReturnType<typeof setTimeout> | null = null
  let outboxTimer: ReturnType<typeof setTimeout> | null = null

  async function poll(): Promise<void> {
    if (stopped) return
    let delay = CONFIG_RETRY_MS
    try {
      const config = await getTelegramConfig(db, key)
      if (config) {
        const updates = await getUpdates(config, fetchImpl, controller.signal)
        if (updates.length > 0) await handleTelegramUpdates(db, key, config, updates)
        delay = 1000
      }
    } catch {
      console.error('Telegram poll failed; retrying.')
      delay = CONFIG_RETRY_MS
    }
    if (!stopped) pollTimer = setTimeout(() => void poll(), delay)
  }

  async function flush(): Promise<void> {
    if (stopped) return
    try {
      const config = await getTelegramConfig(db, key)
      if (config) await flushTelegramOutbox(db, config, fetchImpl, controller.signal)
    } catch {
      console.error('Telegram outbox failed; retrying.')
    }
    if (!stopped) outboxTimer = setTimeout(() => void flush(), OUTBOX_INTERVAL_MS)
  }

  void poll()
  void flush()

  return {
    stop(): void {
      stopped = true
      controller.abort()
      if (pollTimer) clearTimeout(pollTimer)
      if (outboxTimer) clearTimeout(outboxTimer)
      pollTimer = null
      outboxTimer = null
    },
  }
}
