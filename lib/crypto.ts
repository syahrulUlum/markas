import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto'

const VERSION = 'v1'
const KEY_BYTES = 32
const IV_BYTES = 12

export function generateSecretKey(): string {
  return randomBytes(KEY_BYTES).toString('base64url')
}

export function parseSecretKey(value = process.env.MARKAS_SECRET_KEY): Buffer {
  if (!value) throw new Error('MARKAS_SECRET_KEY is required. Generate one with: bun run secret:key')
  const key = Buffer.from(value, 'base64url')
  if (key.length !== KEY_BYTES) throw new Error('MARKAS_SECRET_KEY must be 32 bytes, base64url.')
  return key
}

export function encryptSecret(plaintext: string, key: Buffer): string {
  const iv = randomBytes(IV_BYTES)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()])
  return [
    VERSION,
    iv.toString('base64url'),
    cipher.getAuthTag().toString('base64url'),
    ciphertext.toString('base64url'),
  ].join('.')
}

export function decryptSecret(payload: string, key: Buffer): string {
  const [version, iv, tag, ciphertext] = payload.split('.')
  if (version !== VERSION || !iv || !tag || !ciphertext) {
    throw new Error('Invalid encrypted value')
  }
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64url'))
  decipher.setAuthTag(Buffer.from(tag, 'base64url'))
  return Buffer.concat([
    decipher.update(Buffer.from(ciphertext, 'base64url')),
    decipher.final(),
  ]).toString('utf8')
}

export function generateAgentToken(): string {
  return `mks_${randomBytes(24).toString('base64url')}`
}

export function hashAgentToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}
