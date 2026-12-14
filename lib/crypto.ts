import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto'

const LEGACY_VERSION = 'v1'
const VERSION = 'v2'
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

// AAD (associated data) ties ciphertext to its owner and field so copying a row
// to another agent cannot be decrypted by the server.
export function encryptSecret(plaintext: string, key: Buffer, aad?: string): string {
  const iv = randomBytes(IV_BYTES)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  if (aad !== undefined) cipher.setAAD(Buffer.from(aad, 'utf8'))
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()])
  return [
    aad === undefined ? LEGACY_VERSION : VERSION,
    iv.toString('base64url'),
    cipher.getAuthTag().toString('base64url'),
    ciphertext.toString('base64url'),
  ].join('.')
}

export function decryptSecret(payload: string, key: Buffer, aad?: string): string {
  const [version, iv, tag, ciphertext] = payload.split('.')
  if (!iv || !tag || !ciphertext) throw new Error('Invalid encrypted value')
  if (version === LEGACY_VERSION) {
    if (aad !== undefined) throw new Error('Invalid encrypted value')
  } else if (version === VERSION) {
    if (aad === undefined) throw new Error('Invalid encrypted value')
  } else {
    throw new Error('Invalid encrypted value')
  }
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64url'))
  if (aad !== undefined) decipher.setAAD(Buffer.from(aad, 'utf8'))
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
