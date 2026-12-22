import assert from 'node:assert/strict'

import {
  filterByGroup,
  listGroups,
  moveAccount,
  orderAccounts,
} from '../src/features/authenticator/services/account-order.ts'
import {
  ImportError,
  parseImport,
  toOtpAuthExport,
} from '../src/features/authenticator/services/import-formats.ts'
import {
  DEFAULT_SETTINGS,
  parseSettings,
  serializeSettings,
} from '../src/features/authenticator/services/settings.ts'
import {
  createEncryptedBackup,
  openEncryptedBackup,
} from '../src/features/authenticator/services/backup.ts'
import {
  encodeBase32,
  generateTotpCode,
  isTotpAccount,
  parseOtpAuthUri,
  toOtpAuthUri,
} from '../src/features/authenticator/services/totp.ts'

const secretText = '12345678901234567890'
const secret = encodeBase32(new TextEncoder().encode(secretText))
assert.equal(secret, 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ')

// --- Minimal protobuf encoder to build a Google Authenticator migration payload ---
const varint = (value) => {
  const out = []
  let rest = value
  while (rest > 0x7f) {
    out.push((rest & 0x7f) | 0x80)
    rest = Math.floor(rest / 128)
  }
  out.push(rest)
  return out
}
const bytesField = (field, bytes) => [...varint(field * 8 + 2), ...varint(bytes.length), ...bytes]
const numberField = (field, value) => [...varint(field * 8), ...varint(value)]
const entry = ({ name, issuer, algorithm = 1, digits = 1, type = 2, counter }) =>
  new Uint8Array([
    ...bytesField(1, new TextEncoder().encode(secretText)),
    ...bytesField(2, new TextEncoder().encode(name)),
    ...bytesField(3, new TextEncoder().encode(issuer)),
    ...numberField(4, algorithm),
    ...numberField(5, digits),
    ...numberField(6, type),
    ...(counter === undefined ? [] : numberField(7, counter)),
  ])
const migration = (entries) => {
  const payload = new Uint8Array([
    ...entries.flatMap((item) => bytesField(1, item)),
    ...numberField(2, 1),
    ...numberField(3, 1),
  ])
  return `otpauth-migration://offline?data=${encodeURIComponent(Buffer.from(payload).toString('base64'))}`
}

const google = parseImport(
  migration([
    entry({ name: 'Acme:alice@example.com', issuer: 'Acme', algorithm: 2, digits: 2 }),
    entry({ name: 'bob', issuer: 'Counter', type: 1, counter: 7 }),
    entry({ name: 'md5', issuer: 'Legacy', algorithm: 4 }),
  ])
)
assert.equal(google.skipped, 1)
assert.deepEqual(google.accounts, [
  { issuer: 'Acme', name: 'alice@example.com', secret, algorithm: 'SHA256', digits: 8, period: 30 },
  {
    issuer: 'Counter',
    name: 'bob',
    secret,
    algorithm: 'SHA1',
    digits: 6,
    period: 30,
    type: 'hotp',
    counter: 7,
  },
])
assert.throws(() => parseImport('otpauth-migration://offline?data=@@@'), ImportError)
assert.throws(() => parseImport('otpauth-migration://offline'), ImportError)

// --- Aegis (plain) ---
const aegis = parseImport(
  JSON.stringify({
    version: 1,
    header: { slots: null, params: null },
    db: {
      version: 2,
      entries: [
        {
          type: 'totp',
          name: 'alice',
          issuer: 'Acme',
          favorite: true,
          groups: ['g1'],
          info: { secret, algo: 'SHA1', digits: 6, period: 30 },
        },
        { type: 'steam', name: 'gamer', issuer: 'Steam', info: { secret } },
        {
          type: 'hotp',
          name: 'h',
          issuer: 'H',
          info: { secret, algo: 'SHA512', digits: 8, counter: 3 },
        },
      ],
      groups: [{ uuid: 'g1', name: 'Work' }],
    },
  })
)
assert.equal(aegis.skipped, 1)
assert.deepEqual(aegis.accounts[0], {
  issuer: 'Acme',
  name: 'alice',
  secret,
  algorithm: 'SHA1',
  digits: 6,
  period: 30,
  group: 'Work',
  favorite: true,
})
assert.equal(aegis.accounts[1]?.type, 'hotp')
assert.throws(
  () => parseImport(JSON.stringify({ version: 1, header: { slots: [{}] }, db: 'ciphertext' })),
  (error) => error instanceof ImportError && error.reason === 'encrypted'
)

// --- 2FAS (plain) ---
const twofas = parseImport(
  JSON.stringify({
    schemaVersion: 4,
    groups: [{ id: 'x', name: 'Personal' }],
    services: [
      {
        name: 'GitHub',
        secret,
        groupId: 'x',
        otp: {
          account: 'carol',
          issuer: 'GitHub',
          digits: 6,
          period: 30,
          algorithm: 'SHA1',
          tokenType: 'TOTP',
        },
      },
      { name: 'Broken', secret: '!!', otp: { tokenType: 'TOTP' } },
    ],
  })
)
assert.equal(twofas.skipped, 1)
assert.deepEqual(twofas.accounts, [
  {
    issuer: 'GitHub',
    name: 'carol',
    secret,
    algorithm: 'SHA1',
    digits: 6,
    period: 30,
    group: 'Personal',
  },
])
assert.throws(
  () => parseImport(JSON.stringify({ servicesEncrypted: 'abc', schemaVersion: 4 })),
  (error) => error instanceof ImportError && error.reason === 'encrypted'
)

// --- Plain otpauth list and export round trip ---
const uriList = parseImport(
  `otpauth://totp/A:one?secret=${secret}&issuer=A\n\notpauth://hotp/B:two?secret=${secret}&counter=5`
)
assert.equal(uriList.accounts.length, 2)
assert.equal(uriList.accounts[1]?.counter, 5)
assert.throws(() => parseImport('hello'), ImportError)
assert.throws(() => parseImport('   '), ImportError)

const sample = [
  { id: '1', issuer: 'Acme', name: 'a b@c', secret, algorithm: 'SHA256', digits: 8, period: 60 },
  {
    id: '2',
    issuer: '',
    name: 'solo',
    secret,
    algorithm: 'SHA1',
    digits: 6,
    period: 30,
    type: 'hotp',
    counter: 9,
  },
]
const exported = toOtpAuthExport(sample)
const reimported = parseImport(exported).accounts
assert.deepEqual(
  reimported,
  sample.map(({ id, ...rest }) => rest)
)
assert.equal(toOtpAuthUri(sample[0]).startsWith('otpauth://totp/Acme:a%20b%40c?'), true)

// --- HOTP RFC 4226 vectors ---
const hotp = {
  id: 'h',
  issuer: 'RFC',
  name: 'hotp',
  secret,
  algorithm: 'SHA1',
  digits: 6,
  period: 30,
  type: 'hotp',
}
const expected = ['755224', '287082', '359152', '969429', '338314']
for (const [counter, code] of expected.entries()) {
  assert.equal(await generateTotpCode({ ...hotp, counter }, 0), code)
}
assert.throws(() => parseOtpAuthUri(`otpauth://hotp/x?secret=${secret}`))
assert.equal(isTotpAccount({ ...hotp }), false, 'hotp requires a counter')
assert.equal(isTotpAccount({ ...hotp, counter: 0 }), true)
assert.equal(isTotpAccount({ ...hotp, counter: 0, group: 'x'.repeat(61) }), false)

// --- Optional fields survive an encrypted backup ---
const rich = [
  { ...sample[0], group: 'Work', favorite: true },
  { ...hotp, counter: 4 },
]
assert.deepEqual(
  await openEncryptedBackup(await createEncryptedBackup(rich, '123456'), '123456'),
  rich
)

// --- Ordering, favorites, groups ---
const list = [
  { ...hotp, id: 'a', issuer: 'Alpha', type: undefined, counter: undefined },
  {
    ...hotp,
    id: 'b',
    issuer: 'Beta',
    type: undefined,
    counter: undefined,
    favorite: true,
    group: 'Work',
  },
  { ...hotp, id: 'c', issuer: 'Gamma', type: undefined, counter: undefined, favorite: true },
  { ...hotp, id: 'd', issuer: 'Delta', type: undefined, counter: undefined, group: 'Work' },
]
assert.deepEqual(
  orderAccounts(list, 'manual', 'en').map((a) => a.id),
  ['b', 'c', 'a', 'd']
)
assert.deepEqual(
  orderAccounts(list, 'descending', 'en').map((a) => a.id),
  ['c', 'b', 'd', 'a']
)
assert.equal(moveAccount(list, 'a', -1), list, 'cannot cross the favorites tier upward')
assert.deepEqual(
  moveAccount(list, 'a', 1).map((a) => a.id),
  ['b', 'c', 'd', 'a']
)
assert.deepEqual(listGroups(list, 'en'), ['Work'])
assert.deepEqual(
  filterByGroup(list, { kind: 'group', name: 'Work' }).map((a) => a.id),
  ['b', 'd']
)
assert.deepEqual(
  filterByGroup(list, { kind: 'favorites' }).map((a) => a.id),
  ['b', 'c']
)
assert.equal(filterByGroup(list, { kind: 'all' }), list)

// --- Settings ---
assert.deepEqual(parseSettings(null), DEFAULT_SETTINGS)
assert.deepEqual(parseSettings('garbage'), DEFAULT_SETTINGS)
assert.deepEqual(
  parseSettings(serializeSettings({ lockDelaySeconds: 60, timeOffsetSeconds: -15 })),
  {
    lockDelaySeconds: 60,
    timeOffsetSeconds: -15,
  }
)
assert.deepEqual(
  parseSettings(JSON.stringify({ lockDelaySeconds: 7, timeOffsetSeconds: 9999 })),
  DEFAULT_SETTINGS
)

console.log('Import formats, HOTP, groups/favorites, and settings checks passed')
