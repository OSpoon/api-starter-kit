import { drivers, Encryption } from '@adonisjs/core/encryption'
import { Secret } from '@adonisjs/core/helpers'
import app from '@adonisjs/core/services/app'
import { test } from '@japa/runner'

import { resolveTrustProxy } from '#config/app'
import { resolveEncryptionKeys } from '#security/encryption_keys'

test.group('security baseline helpers', () => {
  test('resolveTrustProxy parses defaults, booleans, and proxy lists', ({ assert }) => {
    assert.equal(resolveTrustProxy(undefined), 'loopback')
    assert.equal(resolveTrustProxy('   '), 'loopback')
    assert.equal(resolveTrustProxy('true'), true)
    assert.equal(resolveTrustProxy('FALSE'), false)
    assert.equal(
      resolveTrustProxy('loopback, linklocal, uniquelocal'),
      'loopback, linklocal, uniquelocal'
    )
  })

  test('resolveEncryptionKeys supports seamless APP_KEY rotation', async ({ assert }) => {
    const oldKey = new Secret('11111111111111111111111111111111')
    const newKey = new Secret('22222222222222222222222222222222')
    const previous = new Secret(
      ` ${oldKey.release()} , , ${newKey.release()}, ${oldKey.release()} `
    )

    const resolved = resolveEncryptionKeys(newKey, previous)
    assert.deepEqual(
      resolved.map((k) => k.release()),
      [newKey.release(), oldKey.release()]
    )

    const legacyEncryptor = new Encryption(
      await drivers.aes256gcm({ keys: [oldKey], id: 'gcm' }).resolver(app)
    )
    const rotatedEncryptor = new Encryption(
      await drivers.aes256gcm({ keys: resolved, id: 'gcm' }).resolver(app)
    )

    const legacyCiphertext = legacyEncryptor.encrypt('secret-totp-seed')
    assert.equal(rotatedEncryptor.decrypt(legacyCiphertext), 'secret-totp-seed')

    const freshCiphertext = rotatedEncryptor.encrypt('fresh-secret')
    assert.equal(rotatedEncryptor.decrypt(freshCiphertext), 'fresh-secret')
    assert.isNull(legacyEncryptor.decrypt(freshCiphertext))
  })
})
