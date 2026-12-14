import { parseSecretKey } from './crypto.ts'

export interface ServerSecretKey {
  key?: Buffer
  warning?: string
}

export function loadServerSecretKey(value = process.env.MARKAS_SECRET_KEY): ServerSecretKey {
  if (!value) {
    return {
      warning: 'MARKAS_SECRET_KEY is not set: private agent API and Telegram are disabled.',
    }
  }
  try {
    return { key: parseSecretKey(value) }
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error)
    return {
      warning: `MARKAS_SECRET_KEY is invalid (${detail}): private agent API and Telegram are disabled.`,
    }
  }
}
