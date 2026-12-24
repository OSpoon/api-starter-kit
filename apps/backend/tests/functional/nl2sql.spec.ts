import testUtils from '@adonisjs/core/services/test_utils'
import { test } from '@japa/runner'

import nl2sqlConfig from '#config/nl2sql'
import Permission from '#models/permission'
import Role from '#models/role'
import User from '#models/user'

async function createUserWithPermissions(email: string, permissionCodes: string[]) {
  const user = await User.create({
    email,
    password: 'Password123!',
    fullName: email,
  })
  const role = await Role.create({
    code: `role_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    name: 'Test Role',
    isSystem: false,
  })
  if (permissionCodes.length > 0) {
    const permissions = await Permission.query().whereIn('code', permissionCodes)
    await role.related('permissions').attach(permissions.map((p) => p.id))
  }
  await user.related('roles').attach([role.id])
  return user
}

test.group('nl2sql external data sources & AI tool', (group) => {
  group.each.setup(() => testUtils.db().wrapInGlobalTransaction())

  test('enforces nl2sql:read and nl2sql:manage permissions on data source endpoints', async ({
    client,
    assert,
  }) => {
    const viewer = await createUserWithPermissions('nl2sql-viewer@example.com', ['nl2sql:read'])
    const outsider = await createUserWithPermissions('nl2sql-outsider@example.com', [])
    const manager = await createUserWithPermissions('nl2sql-manager@example.com', [
      'nl2sql:read',
      'nl2sql:manage',
    ])

    const deniedRead = await client.get('/api/v1/system/nl2sql/data-sources').loginAs(outsider)
    deniedRead.assertStatus(403)

    const allowedRead = await client.get('/api/v1/system/nl2sql/data-sources').loginAs(viewer)
    allowedRead.assertStatus(200)

    const deniedCreate = await client
      .post('/api/v1/system/nl2sql/data-sources')
      .loginAs(viewer)
      .json({
        name: 'Analytics DB',
        dialect: 'postgres',
        host: '10.0.0.50',
        port: 5432,
        database: 'analytics',
        username: 'ro_user',
        password: 'secret-password',
      })
    deniedCreate.assertStatus(403)

    const created = await client
      .post('/api/v1/system/nl2sql/data-sources')
      .loginAs(manager)
      .json({
        name: 'Analytics DB',
        dialect: 'postgres',
        host: '10.0.0.50',
        port: 5432,
        database: 'analytics',
        username: 'ro_user',
        password: 'secret-password',
        tableAllowlist: ['orders'],
      })
    created.assertStatus(201)
    const createdData = created.body().data as Record<string, unknown>
    assert.equal(createdData.name, 'Analytics DB')
    assert.isTrue(createdData.hasPassword)
    assert.isUndefined(createdData.passwordEncrypted)
    assert.isUndefined(createdData.password)

    // Blocks primary application database
    const primary = nl2sqlConfig.primaryDatabase
    const blockedPrimary = await client
      .post('/api/v1/system/nl2sql/data-sources')
      .loginAs(manager)
      .json({
        name: 'Primary DB Attempt',
        dialect: 'postgres',
        host: primary.host,
        port: primary.port,
        database: primary.database,
        username: 'ro_user',
        password: 'secret',
      })
    blockedPrimary.assertStatus(422)
  })
})
