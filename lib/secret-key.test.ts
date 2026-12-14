import { expect, test } from 'bun:test'
import { generateSecretKey } from './crypto.ts'
import { loadServerSecretKey } from './secret-key.ts'

test('loadServerSecretKey distinguishes missing and invalid keys', () => {
  expect(loadServerSecretKey(undefined)).toEqual({
    warning: 'MARKAS_SECRET_KEY is not set: private agent API and Telegram are disabled.',
  })
  const short = loadServerSecretKey('short')
  expect(short.key).toBeUndefined()
  expect(short.warning).toContain('MARKAS_SECRET_KEY is invalid')
  expect(short.warning).toContain('must be 32 bytes')
  const valid = loadServerSecretKey(generateSecretKey())
  expect(valid.key).toHaveLength(32)
  expect(valid.warning).toBeUndefined()
})
