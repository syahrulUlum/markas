import type { Row } from '@libsql/client'
import { getAgentById } from './agents.ts'
import type { Agent } from './types.ts'
import {
  decryptSecret,
  encryptSecret,
  generateAgentToken,
  hashAgentToken,
} from './crypto.ts'
import type { Db } from './db.ts'
import { ValidationError } from './errors.ts'
import { newId } from './ids.ts'

const NAME_PATTERN = /^[a-z0-9][a-z0-9_.-]{0,63}$/
const TYPE_PATTERN = /^[a-z0-9_-]{1,32}$/
const SETTINGS_MAX_BYTES = 32 * 1024
const SECRET_MAX_BYTES = 16 * 1024
const MESSAGE_MAX_BYTES = 16 * 1024
const TELEGRAM_MAX_BYTES = 4096
const REQUEST_MAX_BYTES = 16 * 1024
const OUTBOX_MAX_ATTEMPTS = 5

export type RequestStatus = 'new' | 'processing' | 'waiting' | 'done' | 'failed'
const REQUEST_STATUSES: RequestStatus[] = ['new', 'processing', 'waiting', 'done', 'failed']

export interface SecretMetadata {
  name: string
  type: string
  updatedAt: string
}

export interface AgentMessage {
  id: string
  fromAgent: string | null
  toAgent: string
  requestId: string | null
  body: string
  status: 'new' | 'read'
  createdAt: string
  readAt: string | null
}

export interface UserRequest {
  id: string
  source: string
  chatId: string | null
  messageId: string | null
  body: string
  status: RequestStatus
  createdAt: string
  updatedAt: string
}

export interface TelegramMessage {
  id: string
  requestId: string | null
  chatId: string
  body: string
  status: 'pending' | 'sent' | 'failed'
  attempts: number
  createdAt: string
  sentAt: string | null
}

export interface TelegramConfig {
  token: string
  chatId: string
  offset: number
}

export function telegramConfigFromEnv(
  env: NodeJS.ProcessEnv = process.env,
): { token: string; chatId: string } | null {
  const token = env.TELEGRAM_BOT_TOKEN
  const chatId = env.TELEGRAM_CHAT_ID
  return token && chatId ? { token, chatId } : null
}

function normalizeName(name: string): string {
  const normalized = name.trim().toLowerCase()
  if (!NAME_PATTERN.test(normalized)) throw new ValidationError(400, `Invalid name: ${name}`)
  return normalized
}

function normalizeType(type: string): string {
  const normalized = type.trim().toLowerCase()
  if (!TYPE_PATTERN.test(normalized)) throw new ValidationError(400, `Invalid secret type: ${type}`)
  return normalized
}

function nonEmpty(value: string, label: string, maxBytes: number): string {
  if (typeof value !== 'string' || value.length === 0) {
    throw new ValidationError(400, `${label} is required`)
  }
  if (Buffer.byteLength(value, 'utf8') > maxBytes) {
    throw new ValidationError(413, `${label} is too large`)
  }
  return value
}

function settingsObject(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new ValidationError(400, 'Settings must be a JSON object')
  }
  return value as Record<string, unknown>
}

const settingsAad = (agentId: string): string => `settings:${agentId}`
const secretAad = (agentId: string, name: string): string => `secret:${agentId}:${name}`
const configAad = (key: string): string => `app_config:${key}`

async function one(db: Db, sql: string, args: unknown[]): Promise<Row | undefined> {
  const result = await db.execute({ sql, args: args as never })
  return result.rows[0]
}

export async function getAgentSettings(
  db: Db,
  agentId: string,
  key: Buffer,
): Promise<Record<string, unknown> | null> {
  const row = await one(db, 'SELECT ciphertext FROM agent_settings WHERE agent_id = ?', [agentId])
  if (!row) return null
  return settingsObject(JSON.parse(decryptSecret(String(row.ciphertext), key, settingsAad(agentId))))
}

export async function setAgentSettings(
  db: Db,
  agentId: string,
  value: unknown,
  key: Buffer,
): Promise<void> {
  const settings = settingsObject(value)
  const json = JSON.stringify(settings)
  if (Buffer.byteLength(json, 'utf8') > SETTINGS_MAX_BYTES) {
    throw new ValidationError(413, 'Settings are too large')
  }
  await db.execute({
    sql: `INSERT INTO agent_settings (agent_id, ciphertext, updated_at) VALUES (?, ?, ?)
          ON CONFLICT(agent_id) DO UPDATE SET ciphertext = excluded.ciphertext,
            updated_at = excluded.updated_at`,
    args: [agentId, encryptSecret(json, key, settingsAad(agentId)), new Date().toISOString()],
  })
}

export async function listAgentSecrets(db: Db, agentId: string): Promise<SecretMetadata[]> {
  const result = await db.execute({
    sql: 'SELECT name, type, updated_at FROM agent_secrets WHERE agent_id = ? ORDER BY name',
    args: [agentId],
  })
  return result.rows.map((row) => ({
    name: String(row.name),
    type: String(row.type),
    updatedAt: String(row.updated_at),
  }))
}

export async function setAgentSecret(
  db: Db,
  agentId: string,
  name: string,
  value: string,
  type: string,
  key: Buffer,
): Promise<void> {
  const normalized = normalizeName(name)
  const normalizedType = normalizeType(type)
  const secret = nonEmpty(value, 'Secret value', SECRET_MAX_BYTES)
  await db.execute({
    sql: `INSERT INTO agent_secrets (agent_id, name, type, ciphertext, updated_at)
          VALUES (?, ?, ?, ?, ?)
          ON CONFLICT(agent_id, name) DO UPDATE SET type = excluded.type,
            ciphertext = excluded.ciphertext, updated_at = excluded.updated_at`,
    args: [
      agentId,
      normalized,
      normalizedType,
      encryptSecret(secret, key, secretAad(agentId, normalized)),
      new Date().toISOString(),
    ],
  })
}

export async function getAgentSecret(
  db: Db,
  agentId: string,
  name: string,
  key: Buffer,
): Promise<string | null> {
  const normalized = normalizeName(name)
  const row = await one(db, 'SELECT ciphertext FROM agent_secrets WHERE agent_id = ? AND name = ?', [
    agentId,
    normalized,
  ])
  return row ? decryptSecret(String(row.ciphertext), key, secretAad(agentId, normalized)) : null
}

export async function deleteAgentSecret(db: Db, agentId: string, name: string): Promise<boolean> {
  const result = await db.execute({
    sql: 'DELETE FROM agent_secrets WHERE agent_id = ? AND name = ?',
    args: [agentId, normalizeName(name)],
  })
  return result.rowsAffected > 0
}

export async function issueAgentToken(db: Db, agentId: string): Promise<string> {
  const token = generateAgentToken()
  await db.execute({
    sql: `INSERT INTO agent_tokens (agent_id, token_hash, created_at) VALUES (?, ?, ?)
          ON CONFLICT(agent_id) DO UPDATE SET token_hash = excluded.token_hash,
            created_at = excluded.created_at`,
    args: [agentId, hashAgentToken(token), new Date().toISOString()],
  })
  return token
}

export async function agentHasToken(db: Db, agentId: string): Promise<boolean> {
  return Boolean(await one(db, 'SELECT 1 AS ok FROM agent_tokens WHERE agent_id = ?', [agentId]))
}

export async function findAgentByToken(
  db: Db,
  token: string,
): Promise<Agent | undefined> {
  const row = await one(db, 'SELECT agent_id FROM agent_tokens WHERE token_hash = ?', [
    hashAgentToken(token),
  ])
  return row ? getAgentById(db, String(row.agent_id)) : undefined
}

export async function setAppConfig(
  db: Db,
  configKey: string,
  value: string,
  secret: boolean,
  key: Buffer,
): Promise<void> {
  const normalized = normalizeName(configKey)
  const stored = secret ? encryptSecret(value, key, configAad(normalized)) : value
  await db.execute({
    sql: `INSERT INTO app_config (key, value, secret, updated_at) VALUES (?, ?, ?, ?)
          ON CONFLICT(key) DO UPDATE SET value = excluded.value, secret = excluded.secret,
            updated_at = excluded.updated_at`,
    args: [normalized, stored, secret ? 1 : 0, new Date().toISOString()],
  })
}

export async function getAppConfig(
  db: Db,
  configKey: string,
  key: Buffer,
): Promise<string | null> {
  const normalized = normalizeName(configKey)
  const row = await one(db, 'SELECT value, secret FROM app_config WHERE key = ?', [normalized])
  if (!row) return null
  return Number(row.secret) === 1
    ? decryptSecret(String(row.value), key, configAad(normalized))
    : String(row.value)
}

// Old rows use the unauthenticated v1 format. Re-encrypt them once with their
// owner as AAD so copying a ciphertext row stops revealing its value.
export async function migrateLegacyEncrypted(db: Db, key: Buffer): Promise<number> {
  let migrated = 0

  const settings = await db.execute('SELECT agent_id, ciphertext FROM agent_settings')
  for (const row of settings.rows) {
    const payload = String(row.ciphertext)
    const agentId = String(row.agent_id)
    if (!payload.startsWith('v1.')) {
      decryptSecret(payload, key, settingsAad(agentId))
      continue
    }
    const plain = decryptSecret(payload, key)
    await db.execute({
      sql: 'UPDATE agent_settings SET ciphertext = ? WHERE agent_id = ?',
      args: [encryptSecret(plain, key, settingsAad(agentId)), agentId],
    })
    migrated++
  }

  const secrets = await db.execute('SELECT agent_id, name, ciphertext FROM agent_secrets')
  for (const row of secrets.rows) {
    const payload = String(row.ciphertext)
    const agentId = String(row.agent_id)
    const name = String(row.name)
    if (!payload.startsWith('v1.')) {
      decryptSecret(payload, key, secretAad(agentId, name))
      continue
    }
    const plain = decryptSecret(payload, key)
    await db.execute({
      sql: 'UPDATE agent_secrets SET ciphertext = ? WHERE agent_id = ? AND name = ?',
      args: [encryptSecret(plain, key, secretAad(agentId, name)), agentId, name],
    })
    migrated++
  }

  const config = await db.execute('SELECT key, value FROM app_config WHERE secret = 1')
  for (const row of config.rows) {
    const payload = String(row.value)
    const configKey = String(row.key)
    if (!payload.startsWith('v1.')) {
      decryptSecret(payload, key, configAad(configKey))
      continue
    }
    const plain = decryptSecret(payload, key)
    await db.execute({
      sql: 'UPDATE app_config SET value = ? WHERE key = ?',
      args: [encryptSecret(plain, key, configAad(configKey)), configKey],
    })
    migrated++
  }

  return migrated
}

export async function setTelegramConfig(
  db: Db,
  token: string,
  chatId: string,
  key: Buffer,
): Promise<void> {
  await setAppConfig(db, 'telegram_bot_token', nonEmpty(token, 'Bot token', 512), true, key)
  await setAppConfig(db, 'telegram_chat_id', nonEmpty(chatId, 'Chat id', 128), false, key)
}

export async function getTelegramConfig(
  db: Db,
  key: Buffer,
  env: NodeJS.ProcessEnv = process.env,
): Promise<TelegramConfig | null> {
  const fromEnv = telegramConfigFromEnv(env)
  const token = fromEnv?.token ?? (await getAppConfig(db, 'telegram_bot_token', key))
  const chatId = fromEnv?.chatId ?? (await getAppConfig(db, 'telegram_chat_id', key))
  if (!token || !chatId) return null
  const offset = Number(await getAppConfig(db, 'telegram_offset', key)) || 0
  return { token, chatId, offset }
}

export async function getTelegramChatId(
  db: Db,
  key: Buffer,
  env: NodeJS.ProcessEnv = process.env,
): Promise<string | null> {
  return env.TELEGRAM_CHAT_ID || (await getAppConfig(db, 'telegram_chat_id', key))
}

export async function setTelegramOffset(db: Db, offset: number, key: Buffer): Promise<void> {
  await setAppConfig(db, 'telegram_offset', String(offset), false, key)
}

export async function createRequest(
  db: Db,
  input: {
    id?: string
    source?: string
    chatId?: string
    messageId?: string
    body: string
  },
): Promise<boolean> {
  const now = new Date().toISOString()
  const id = input.id ?? newId()
  const result = await db.execute({
    sql: `INSERT OR IGNORE INTO requests
            (id, source, chat_id, message_id, body, status, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, 'new', ?, ?)`,
    args: [
      id,
      input.source ?? 'telegram',
      input.chatId ?? null,
      input.messageId ?? null,
      nonEmpty(input.body, 'Request body', REQUEST_MAX_BYTES),
      now,
      now,
    ],
  })
  return result.rowsAffected > 0
}

export async function listRequests(
  db: Db,
  status?: RequestStatus,
): Promise<UserRequest[]> {
  const result = await db.execute({
    sql: `SELECT * FROM requests${status === undefined ? '' : ' WHERE status = ?'}
          ORDER BY created_at ${status === undefined ? 'DESC' : 'ASC'} LIMIT 100`,
    args: status === undefined ? [] : [status],
  })
  return result.rows.map((row) => ({
    id: String(row.id),
    source: String(row.source),
    chatId: row.chat_id == null ? null : String(row.chat_id),
    messageId: row.message_id == null ? null : String(row.message_id),
    body: String(row.body),
    status: String(row.status) as RequestStatus,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  }))
}

export async function setRequestStatus(
  db: Db,
  id: string,
  status: RequestStatus,
): Promise<boolean> {
  if (!REQUEST_STATUSES.includes(status)) {
    throw new ValidationError(400, `Invalid request status: ${status}`)
  }
  const result = await db.execute({
    sql: 'UPDATE requests SET status = ?, updated_at = ? WHERE id = ?',
    args: [status, new Date().toISOString(), id],
  })
  return result.rowsAffected > 0
}

export async function getRequest(db: Db, id: string): Promise<UserRequest | null> {
  const row = await one(db, 'SELECT * FROM requests WHERE id = ?', [id])
  if (!row) return null
  return {
    id: String(row.id),
    source: String(row.source),
    chatId: row.chat_id == null ? null : String(row.chat_id),
    messageId: row.message_id == null ? null : String(row.message_id),
    body: String(row.body),
    status: String(row.status) as RequestStatus,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  }
}

function toMessage(row: Row): AgentMessage {
  return {
    id: String(row.id),
    fromAgent: row.from_agent == null ? null : String(row.from_agent),
    toAgent: String(row.to_agent),
    requestId: row.request_id == null ? null : String(row.request_id),
    body: String(row.body),
    status: String(row.status) as 'new' | 'read',
    createdAt: String(row.created_at),
    readAt: row.read_at == null ? null : String(row.read_at),
  }
}

export async function sendAgentMessage(
  db: Db,
  input: {
    fromAgent: string
    toAgent: string
    body: string
    requestId?: string
  },
): Promise<AgentMessage> {
  const id = newId()
  const createdAt = new Date().toISOString()
  await db.execute({
    sql: `INSERT INTO agent_messages
            (id, from_agent, to_agent, request_id, body, status, created_at)
          VALUES (?, ?, ?, ?, ?, 'new', ?)`,
    args: [
      id,
      input.fromAgent,
      input.toAgent,
      input.requestId ?? null,
      nonEmpty(input.body, 'Message body', MESSAGE_MAX_BYTES),
      createdAt,
    ],
  })
  return {
    id,
    fromAgent: input.fromAgent,
    toAgent: input.toAgent,
    requestId: input.requestId ?? null,
    body: input.body,
    status: 'new',
    createdAt,
    readAt: null,
  }
}

export async function listAgentMessages(
  db: Db,
  agentId: string,
  status?: 'new' | 'read',
): Promise<AgentMessage[]> {
  const result = await db.execute({
    sql: `SELECT * FROM agent_messages WHERE to_agent = ?${status === undefined ? '' : ' AND status = ?'}
          ORDER BY created_at ${status === undefined ? 'DESC' : 'ASC'} LIMIT 100`,
    args: status === undefined ? [agentId] : [agentId, status],
  })
  return result.rows.map(toMessage)
}

export async function markAgentMessageRead(
  db: Db,
  agentId: string,
  id: string,
): Promise<boolean> {
  const result = await db.execute({
    sql: `UPDATE agent_messages SET status = 'read', read_at = ?
          WHERE id = ? AND to_agent = ? AND status = 'new'`,
    args: [new Date().toISOString(), id, agentId],
  })
  return result.rowsAffected > 0
}

function toTelegramMessage(row: Row): TelegramMessage {
  return {
    id: String(row.id),
    requestId: row.request_id == null ? null : String(row.request_id),
    chatId: String(row.chat_id),
    body: String(row.body),
    status: String(row.status) as 'pending' | 'sent' | 'failed',
    attempts: Number(row.attempts),
    createdAt: String(row.created_at),
    sentAt: row.sent_at == null ? null : String(row.sent_at),
  }
}

export async function queueTelegramMessage(
  db: Db,
  input: { requestId?: string; chatId: string; body: string },
): Promise<string> {
  const id = newId()
  await db.execute({
    sql: `INSERT INTO telegram_outbox (id, request_id, chat_id, body, status, attempts, created_at)
          VALUES (?, ?, ?, ?, 'pending', 0, ?)`,
    args: [
      id,
      input.requestId ?? null,
      nonEmpty(input.chatId, 'Chat id', 128),
      nonEmpty(input.body, 'Telegram message', TELEGRAM_MAX_BYTES),
      new Date().toISOString(),
    ],
  })
  return id
}

export async function listPendingTelegramMessages(
  db: Db,
  limit = 20,
): Promise<TelegramMessage[]> {
  const result = await db.execute({
    sql: `SELECT * FROM telegram_outbox WHERE status = 'pending'
          ORDER BY created_at ASC LIMIT ?`,
    args: [limit],
  })
  return result.rows.map(toTelegramMessage)
}

export async function markTelegramSent(db: Db, id: string): Promise<void> {
  await db.execute({
    sql: "UPDATE telegram_outbox SET status = 'sent', sent_at = ? WHERE id = ?",
    args: [new Date().toISOString(), id],
  })
}

export async function markTelegramAttempt(db: Db, id: string): Promise<void> {
  await db.execute({
    sql: `UPDATE telegram_outbox
          SET attempts = attempts + 1,
              status = CASE WHEN attempts + 1 >= ? THEN 'failed' ELSE status END
          WHERE id = ?`,
    args: [OUTBOX_MAX_ATTEMPTS, id],
  })
}
