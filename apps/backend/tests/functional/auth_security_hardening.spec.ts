import { randomUUID } from 'node:crypto'

import testUtils from '@adonisjs/core/services/test_utils'
import { test } from '@japa/runner'
import { DateTime } from 'luxon'

import Permission from '#models/permission'
import Role from '#models/role'
import User from '#models/user'
import { issueLoginToken } from '#security/user_credentials'

function uniqueEmail(prefix: string) {
  return `${prefix}-${randomUUID()}@example.com`
}

async function createUserWithPermissions(codes: string[], password = 'Strong#Password!2026A') {
  const user = await User.create({
    fullName: 'Security Test User',
    email: uniqueEmail('sec'),
    password,
  })
  if (codes.length) {
    const role = await Role.create({
      code: `sec-${randomUUID().slice(0, 8)}`,
      name: 'Security Role',
      description: 'Test role',
    })
    const permissions = await Permission.query().whereIn('code', codes)
    await role.related('permissions').attach(permissions.map((p) => p.id))
    await user.related('roles').attach([role.id])
  }
  const token = await User.accessTokens.create(user)
  return { user, token: token.value!.release(), password }
}

test.group('Auth security hardening', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  test('rejects a login verified before a concurrent password reset', async ({ assert }) => {
    const { user } = await createUserWithPermissions([])
    const verified = await User.findOrFail(user.id)
    user.password = 'Changed#Password!2026A'
    await user.save()
    try {
      await issueLoginToken(verified)
      assert.fail('Issued a token for outdated credentials')
    } catch (error) {
      assert.propertyVal(error, 'code', 'E_INVALID_CREDENTIALS')
    }
  })

  test('locks login after 5 consecutive failed attempts and blocks valid password until unlocked', async ({
    client,
    assert,
  }) => {
    const password = 'Strong#Password!2026A'
    const user = await User.create({
      fullName: 'Lockout User',
      email: uniqueEmail('lock'),
      password,
    })

    for (let i = 0; i < 5; i++) {
      const res = await client
        .post('/api/v1/auth/login')
        .json({ email: user.email, password: 'Wrong#Password!999' })
      res.assertStatus(401)
    }

    await user.refresh()
    assert.isAtLeast(user.failedLoginAttempts, 5)
    assert.isNotNull(user.lockedUntil)
    assert.isTrue(user.lockedUntil! > DateTime.now())

    // Even the correct password must be rejected while locked.
    const lockedRes = await client.post('/api/v1/auth/login').json({ email: user.email, password })
    lockedRes.assertStatus(401)
    assert.equal((lockedRes.body() as { code?: string }).code, 'E_AUTH_ACCOUNT_LOCKED')
  })

  test('revokes other tokens on self-service password change while keeping the current token', async ({
    client,
    assert,
  }) => {
    const { user, token: currentToken, password } = await createUserWithPermissions([])
    const otherAccessToken = await User.accessTokens.create(user)
    const otherToken = otherAccessToken.value!.release()

    const changeRes = await client.put('/api/v1/account/password').bearerToken(currentToken).json({
      currentPassword: password,
      password: 'NewStrong#Password!2026B',
      passwordConfirmation: 'NewStrong#Password!2026B',
    })
    changeRes.assertStatus(200)

    const currentCheck = await client.get('/api/v1/account/profile').bearerToken(currentToken)
    currentCheck.assertStatus(200)

    const otherCheck = await client.get('/api/v1/account/profile').bearerToken(otherToken)
    otherCheck.assertStatus(401)
    const reloaded = await User.findOrFail(user.id)
    assert.isNotNull(reloaded.passwordChangedAt)
  })

  test('admin reset-password updates passwordChangedAt, clears lockout, and revokes all tokens', async ({
    client,
    assert,
  }) => {
    const { token: adminToken } = await createUserWithPermissions(['users:update'])
    const { user: target, token: targetToken } = await createUserWithPermissions([])
    target.failedLoginAttempts = 5
    target.lockedUntil = DateTime.now().plus({ minutes: 15 })
    await target.save()

    const resetRes = await client
      .post(`/api/v1/system/users/${target.id}/reset-password`)
      .bearerToken(adminToken)
    resetRes.assertStatus(200)
    assert.isString(resetRes.body().data.initialPassword)

    await target.refresh()
    assert.equal(target.failedLoginAttempts, 0)
    assert.isNull(target.lockedUntil)
    assert.isNotNull(target.passwordChangedAt)

    const checkOld = await client.get('/api/v1/account/profile').bearerToken(targetToken)
    checkOld.assertStatus(401)
  })

  test('manages user enabled/disabled status with permission check and token revocation', async ({
    client,
    assert,
  }) => {
    const { token: readerToken } = await createUserWithPermissions(['users:read'])
    const { user: admin, token: adminToken } = await createUserWithPermissions([
      'users:read',
      'users:update',
    ])
    const {
      user: target,
      token: targetToken,
      password: targetPassword,
    } = await createUserWithPermissions([])

    const denied = await client
      .patch(`/api/v1/system/users/${target.id}/status`)
      .bearerToken(readerToken)
      .json({ disabled: true })
    denied.assertStatus(403)

    const selfDisable = await client
      .patch(`/api/v1/system/users/${admin.id}/status`)
      .bearerToken(adminToken)
      .json({ disabled: true })
    selfDisable.assertStatus(403)

    const disableRes = await client
      .patch(`/api/v1/system/users/${target.id}/status`)
      .bearerToken(adminToken)
      .json({ disabled: true })
    disableRes.assertStatus(200)
    assert.isTrue(disableRes.body().data.disabled)

    const afterDisable = await client.get('/api/v1/account/profile').bearerToken(targetToken)
    afterDisable.assertStatus(401)

    const disabledLoginRes = await client
      .post('/api/v1/auth/login')
      .json({ email: target.email, password: targetPassword })
    disabledLoginRes.assertStatus(401)
    assert.equal((disabledLoginRes.body() as { code?: string }).code, 'E_AUTH_ACCOUNT_DISABLED')

    const listRes = await client
      .get(`/api/v1/system/users?email=${encodeURIComponent(target.email)}`)
      .bearerToken(adminToken)
    listRes.assertStatus(200)
    const row = listRes.body().data.items[0]
    assert.isNotNull(row.disabledAt)
    assert.property(row, 'lockedUntil')
    assert.property(row, 'passwordChangedAt')

    const enableRes = await client
      .patch(`/api/v1/system/users/${target.id}/status`)
      .bearerToken(adminToken)
      .json({ disabled: false })
    enableRes.assertStatus(200)
    assert.isFalse(enableRes.body().data.disabled)
  })
})
