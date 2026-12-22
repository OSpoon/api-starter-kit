import assert from 'node:assert/strict'

import { parseOtpAuthUri } from '../src/features/authenticator/services/totp.ts'
import {
  InvalidVaultError,
  parseVault,
  serializeVault,
} from '../src/features/authenticator/services/vault-format.ts'

const account = {
  id: 'a',
  issuer: 'Acme',
  name: 'alice',
  secret: 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ',
  algorithm: 'SHA1',
  digits: 6,
  period: 30,
}

// Current format round trips; legacy bare arrays are still readable.
assert.deepEqual(parseVault(serializeVault([account])), [account])
assert.deepEqual(parseVault(JSON.stringify([account])), [account])
assert.deepEqual(parseVault(serializeVault([])), [])

// Unreadable data is rejected, never treated as an empty vault.
for (const raw of [
  'not json',
  'null',
  '{}',
  JSON.stringify({ version: 2, accounts: [account] }),
  JSON.stringify({ version: 1, accounts: 'x' }),
  JSON.stringify({ version: 1, accounts: [{ ...account, digits: 99 }] }),
  JSON.stringify([{ id: 'x' }]),
]) {
  assert.throws(() => parseVault(raw), InvalidVaultError, raw)
}

// URI shape produced by the backend 2FA setup (otplib generateURI).
const backendUri = `otpauth://totp/Starter:admin%40example.com?secret=${account.secret}&issuer=Starter&algorithm=SHA1&digits=6&period=30`
const parsed = parseOtpAuthUri(backendUri)
assert.equal(parsed.issuer, 'Starter')
assert.equal(parsed.name, 'admin@example.com')
assert.equal(parsed.secret, account.secret)

console.log('Vault format and backend 2FA otpauth compatibility checks passed')
