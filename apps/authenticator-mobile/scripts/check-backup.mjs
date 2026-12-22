import assert from 'node:assert/strict'

import {
  createEncryptedBackup,
  openEncryptedBackup,
} from '../src/features/authenticator/services/backup.ts'
import { generateTotpCode, parseOtpAuthUri } from '../src/features/authenticator/services/totp.ts'

const sha1 = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'
const sha256 = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQGEZA'
const sha512 =
  'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQGEZDGNA'
const account = { id: 'a', issuer: 'RFC', name: 'Test', secret: sha1, period: 30 }

// RFC 6238 appendix B, T = 59s, 8 digits.
assert.equal(
  await generateTotpCode({ ...account, secret: sha1, algorithm: 'SHA1', digits: 8 }, 59_000),
  '94287082'
)
assert.equal(
  await generateTotpCode({ ...account, secret: sha256, algorithm: 'SHA256', digits: 8 }, 59_000),
  '46119246'
)
assert.equal(
  await generateTotpCode({ ...account, secret: sha512, algorithm: 'SHA512', digits: 8 }, 59_000),
  '90693936'
)

// otpauth URI parameters are honored; malformed URIs are rejected.
const parsed = parseOtpAuthUri(
  `otpauth://totp/Acme:bob?secret=${sha1}&issuer=Acme&algorithm=SHA256&digits=8&period=60`
)
assert.deepEqual([parsed.algorithm, parsed.digits, parsed.period], ['SHA256', 8, 60])
assert.throws(() => parseOtpAuthUri('https://example.com'))
assert.throws(() => parseOtpAuthUri('otpauth://totp/x?secret=!!!'))

// Backup round trip.
const accounts = [
  { ...account, algorithm: 'SHA1', digits: 6 },
  { ...account, id: 'b', secret: sha256, algorithm: 'SHA256', digits: 8 },
]
const backup = await createEncryptedBackup(accounts, '123456')
assert.ok(!backup.includes(sha1), 'secret must not appear in plaintext')
assert.deepEqual(await openEncryptedBackup(backup, '123456'), accounts)

// Wrong password, tampered ciphertext, invalid input.
await assert.rejects(openEncryptedBackup(backup, '654321'))
const tampered = JSON.parse(backup)
tampered.ciphertext = tampered.ciphertext.replace(
  /.$/,
  tampered.ciphertext.endsWith('A') ? 'B' : 'A'
)
await assert.rejects(openEncryptedBackup(JSON.stringify(tampered), '123456'))
await assert.rejects(openEncryptedBackup(JSON.stringify({ format: 'other' }), '123456'))
await assert.rejects(openEncryptedBackup('not json', '123456'))
await assert.rejects(createEncryptedBackup(accounts, '12345'))
await assert.rejects(createEncryptedBackup([], '123456'))

console.log('SHA-256/512, 8-digit, otpauth parameter, and encrypted backup checks passed')
