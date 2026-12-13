import { generateSecretKey } from '../lib/crypto.ts'

console.log(`MARKAS_SECRET_KEY=${generateSecretKey()}`)
console.error(
  'Simpan nilainya di environment server. Kunci ini tidak disimpan di database; tanpa kunci ini, secret lama tidak bisa dibaca.',
)
