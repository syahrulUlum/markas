import { expect, test } from 'bun:test'
import {
  decryptSecret,
  encryptSecret,
  generateAgentToken,
  generateSecretKey,
  hashAgentToken,
  parseSecretKey,
} from './crypto.ts'

test('secret keys are 32 random bytes in base64url', () => {
  const first = generateSecretKey()
  const second = generateSecretKey()
  expect(first).toMatch(/^[A-Za-z0-9_-]{43}$/)
  expect(first).not.toBe(second)
  expect(parseSecretKey(first)).toHaveLength(32)
})

test('parseSecretKey rejects a missing or wrong-length key', () => {
  expect(() => parseSecretKey('')).toThrow('MARKAS_SECRET_KEY is required')
  expect(() => parseSecretKey('short')).toThrow('must be 32 bytes')
})

test('secrets round-trip and use a fresh nonce', () => {
  const key = parseSecretKey(generateSecretKey())
  const first = encryptSecret('api-key-123', key)
  const second = encryptSecret('api-key-123', key)
  expect(first).not.toBe(second)
  expect(decryptSecret(first, key)).toBe('api-key-123')
  expect(decryptSecret(second, key)).toBe('api-key-123')
})

test('tampered or malformed ciphertext is rejected', () => {
  const key = parseSecretKey(generateSecretKey())
  const payload = encryptSecret('password', key)
  const parts = payload.split('.')
  parts[1] = `${parts[1][0] === 'A' ? 'B' : 'A'}${parts[1].slice(1)}`
  expect(() => decryptSecret(parts.join('.'), key)).toThrow()
  expect(() => decryptSecret('not-encrypted', key)).toThrow('Invalid encrypted value')
})

test('ciphertext bound to aad cannot be decrypted with another aad or without one', () => {
  const key = parseSecretKey(generateSecretKey())
  const payload = encryptSecret('password', key, 'secret:a:k')
  expect(payload.startsWith('v2.')).toBe(true)
  expect(decryptSecret(payload, key, 'secret:a:k')).toBe('password')
  expect(() => decryptSecret(payload, key, 'secret:b:k')).toThrow()
  expect(() => decryptSecret(payload, key)).toThrow('Invalid encrypted value')
  const legacy = encryptSecret('password', key)
  expect(() => decryptSecret(legacy, key, 'secret:a:k')).toThrow('Invalid encrypted value')
})

test('agent tokens are prefixed and hash consistently', () => {
  const token = generateAgentToken()
  expect(token).toMatch(/^mks_[A-Za-z0-9_-]{32}$/)
  expect(hashAgentToken(token)).toBe(hashAgentToken(token))
  expect(hashAgentToken(token)).not.toBe(hashAgentToken(generateAgentToken()))
})
