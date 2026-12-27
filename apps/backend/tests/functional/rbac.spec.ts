import { mkdir, rm, writeFile } from 'node:fs/promises'
import { unlink } from 'node:fs/promises'
import { join } from 'node:path'

import { Bouncer } from '@adonisjs/bouncer'
import app from '@adonisjs/core/services/app'
import testUtils from '@adonisjs/core/services/test_utils'
import openapi from '@foadonis/openapi/services/main'
import { test } from '@japa/runner'

import { access } from '#abilities/main'
import { logRoot } from '#config/logger'
import AuditLog from '#models/audit_log'
import Permission from '#models/permission'
import Role from '#models/role'
import User from '#models/user'
import { generateInitialPassword } from '#security/user_credentials'
import { redactLog, safeLogError } from '#support/log_redaction'

test.group('rbac', (group) => {
  group.each.setup(() => testUtils.db().wrapInGlobalTransaction())

  test('removes unused Markdown editor and media upload permissions', async ({
    client,
    assert,
  }) => {
    const superAdminRole = await Role.findByOrFail('code', 'super-admin')
    const user = await User.create({
      fullName: 'Permission catalog reader',
      email: `permission-catalog-${Date.now()}@example.com`,
      password: generateInitialPassword(),
    })
    await user.related('roles').sync([superAdminRole.id])
    const token = await User.accessTokens.create(user)
    const bearerToken = token.value!.release()

    const response = await client.get('/api/v1/system/permissions/catalog').bearerToken(bearerToken)
    response.assertStatus(200)
    const catalog = response.body() as Array<{ code: string; groupName: string }>
    const codes = catalog.map(({ code }) => code)
    const groups = [...new Set(catalog.map(({ groupName }) => groupName))]
    assert.notInclude(codes, 'markdown-editor:read')
    assert.notInclude(codes, 'media:upload')
    assert.deepEqual(groups, ['工作台', 'Agent管理', '权限管理', '系统管理'])
    assert.isNull(await Permission.findBy('code', 'markdown-editor:read'))
    assert.isNull(await Permission.findBy('code', 'media:upload'))

    const uploader = await User.create({
      fullName: 'Unprivileged uploader',
      email: `unprivileged-uploader-${Date.now()}@example.com`,
      password: generateInitialPassword(),
    })
    const uploaderToken = await User.accessTokens.create(uploader)
    let uploadedFileName: string | undefined
    try {
      const upload = await client
        .post('/api/v1/media/images')
        .bearerToken(uploaderToken.value!.release())
        .file(
          'image',
          Buffer.from(
            'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lScAAAAASUVORK5CYII=',
            'base64'
          ),
          { filename: 'demo.png', contentType: 'image/png' }
        )
      assert.equal(upload.status(), 200, JSON.stringify(upload.body()))
      const url = (upload.body() as { data: { url: string } }).data.url
      uploadedFileName = url.split('/').at(-1)
      assert.match(uploadedFileName ?? '', /^[\da-f-]+\.png$/i)
    } finally {
      if (uploadedFileName) {
        await unlink(app.makePath('storage', 'media', 'images', uploadedFileName))
      }
    }
  })

  test('writes pivot timestamps when assigning permissions to a role', async ({ assert }) => {
    const role = await Role.create({ code: `role-${Date.now()}`, name: 'Test role' })
    const permission = await Permission.query().firstOrFail()

    await role.related('permissions').sync([permission.id])

    const assignedRole = await Role.query()
      .where('id', role.id)
      .preload('permissions')
      .firstOrFail()
    assert.deepEqual(
      assignedRole.permissions.map((item) => item.id),
      [permission.id]
    )
  })

  test('denies an API key delete permission that is not granted by any role', async ({
    assert,
  }) => {
    const permission = await Permission.findByOrFail('code', 'api-keys:read')
    const role = await Role.create({ code: `reader-${Date.now()}`, name: 'Reader' })
    const user = await User.create({
      fullName: 'Reader',
      email: `reader-${Date.now()}@example.com`,
      password: generateInitialPassword(),
    })
    await role.related('permissions').sync([permission.id])
    await user.related('roles').sync([role.id])

    const bouncer = new Bouncer(() => user, { access })
    assert.isFalse(await bouncer.allows('access', 'api-keys:delete'))
  })

  test('uses the Agent configuration permission for IM configuration updates', async ({
    assert,
  }) => {
    const agentUpdatePermission = await Permission.findByOrFail('code', 'agent-config:update')
    const role = await Role.create({ code: `im-reader-${Date.now()}`, name: 'IM operator' })
    const user = await User.create({
      fullName: 'IM operator',
      email: `im-operator-${Date.now()}@example.com`,
      password: generateInitialPassword(),
    })
    await role.related('permissions').sync([agentUpdatePermission.id])
    await user.related('roles').sync([role.id])

    const bouncer = new Bouncer(() => user, { access })
    assert.isTrue(await bouncer.allows('access', 'agent-config:update'))
    assert.isFalse(await bouncer.allows('access', 'llm-config:update'))
  })

  test('protects the service status endpoint with its dedicated read permission', async ({
    client,
  }) => {
    const statusPermission = await Permission.findByOrFail('code', 'system-status:read')
    const statusRole = await Role.create({ code: `status-${Date.now()}`, name: 'Status reader' })
    await statusRole.related('permissions').sync([statusPermission.id])

    const reader = await User.create({
      fullName: 'Status reader',
      email: `status-reader-${Date.now()}@example.com`,
      password: generateInitialPassword(),
    })
    await reader.related('roles').sync([statusRole.id])
    const readerToken = await User.accessTokens.create(reader)

    const allowedResponse = await client
      .get('/api/v1/system/status')
      .bearerToken(readerToken.value!.release())
    allowedResponse.assertStatus(200)

    const allowedAiOverviewResponse = await client
      .get('/api/v1/system/ai-overview')
      .bearerToken(readerToken.value!.release())
    allowedAiOverviewResponse.assertStatus(200)

    const dashboardPermission = await Permission.findByOrFail('code', 'dashboard:view')
    const dashboardRole = await Role.create({
      code: `dashboard-${Date.now()}`,
      name: 'Dashboard reader',
    })
    await dashboardRole.related('permissions').sync([dashboardPermission.id])
    const dashboardReader = await User.create({
      fullName: 'Dashboard reader',
      email: `dashboard-reader-${Date.now()}@example.com`,
      password: generateInitialPassword(),
    })
    await dashboardReader.related('roles').sync([dashboardRole.id])
    const dashboardToken = await User.accessTokens.create(dashboardReader)

    const deniedResponse = await client
      .get('/api/v1/system/status')
      .bearerToken(dashboardToken.value!.release())
    deniedResponse.assertStatus(403)

    const deniedAiOverviewResponse = await client
      .get('/api/v1/system/ai-overview')
      .bearerToken(dashboardToken.value!.release())
    deniedAiOverviewResponse.assertStatus(403)
  })

  test('protects the API log stream with its dedicated read permission', async ({
    client,
    assert,
  }) => {
    const permission = await Permission.findByOrFail('code', 'backend-logs:read')
    const role = await Role.create({ code: `log-reader-${Date.now()}`, name: 'Log reader' })
    await role.related('permissions').sync([permission.id])

    const reader = await User.create({
      fullName: 'Log reader',
      email: `log-reader-${Date.now()}@example.com`,
      password: generateInitialPassword(),
    })
    await reader.related('roles').sync([role.id])
    const bouncer = new Bouncer(() => reader, { access })
    assert.isTrue(await bouncer.allows('access', 'backend-logs:read'))

    const deniedUser = await User.create({
      fullName: 'No log access',
      email: `no-log-access-${Date.now()}@example.com`,
      password: generateInitialPassword(),
    })
    const deniedBouncer = new Bouncer(() => deniedUser, { access })
    assert.isFalse(await deniedBouncer.allows('access', 'backend-logs:read'))
    const token = await User.accessTokens.create(deniedUser)

    const path = '/api/v1/system/logs/history'
    const readerToken = await User.accessTokens.create(reader)
    const auth = readerToken.value!.release()
    const reportPath = '/api/v1/system/logs/client-errors'
    const event = { source: 'vue', kind: 'TypeError', client: 'management', line: 42 } as const
    const unauthenticated = await client.post(reportPath).json(event)
    unauthenticated.assertStatus(401)
    const reported = await client.post(reportPath).bearerToken(auth).json(event)
    reported.assertStatus(200)
    const rejected = await client
      .post(reportPath)
      .bearerToken(auth)
      .json({ ...event, line: -1 })
    rejected.assertStatus(422)
    const deniedToken = await User.accessTokens.create(deniedUser)
    const denied = await client
      .get(path)
      .qs({ service: 'api' })
      .bearerToken(deniedToken.value!.release())
    denied.assertStatus(403)
    const invalid = await client.get(path + '?service=../api').bearerToken(auth)
    invalid.assertStatus(422)
    const traversal = await client
      .get(path)
      .qs({ service: 'api', cursor: '../secret' })
      .bearerToken(auth)
    traversal.assertStatus(422)
    const dir = join(logRoot, 'automation')
    await mkdir(dir, { recursive: true })
    const file = join(dir, 'backend.2099-01-01.1.log')
    const older = join(dir, 'backend.2098-12-31.1.log')
    try {
      await writeFile(older, '{"level":50,"msg":"Example"}\n{"level":30,"msg":"Example"}\n')
      await writeFile(file, Array.from({ length: 501 }, (_, i) => '记录' + i + '\n').join(''))
      const first = await client
        .get(path)
        .header('x-trace-id', 'log-reader-test')
        .qs({ service: 'automation' })
        .bearerToken(auth)
      first.assertStatus(200)
      first.assertHeader('x-trace-id', 'log-reader-test')
      assert.lengthOf(first.body().data.items, 500)
      const second = await client
        .get(path)
        .qs({ service: 'automation', cursor: first.body().data.meta.nextCursor })
        .bearerToken(auth)
      assert.deepEqual(second.body().data.items, [
        '{"level":50,"msg":"Example"}',
        '{"level":30,"msg":"Example"}',
        '记录0',
      ])
      const search = await client
        .get(path)
        .qs({ service: 'automation', keyword: 'example', levels: 'error' })
        .bearerToken(auth)
      assert.deepEqual(search.body().data.items, ['{"level":50,"msg":"Example"}'])
    } finally {
      await rm(older, { force: true })
      await rm(file, { force: true })
    }
    const document = await openapi.buildDocument()
    const report = document.paths[reportPath]?.post
    assert.include(JSON.stringify(report?.requestBody), 'source')
    assert.include(JSON.stringify(report?.responses), '429')
    assert.include(JSON.stringify(report?.security), 'bearerAuth')
    const operation = document.paths[path]?.get
    assert.include(JSON.stringify(operation?.parameters), 'cursor')
    assert.include(JSON.stringify(operation?.security), 'bearerAuth')
    assert.include(JSON.stringify(operation?.responses), 'nextCursor')
    assert.notInclude(
      JSON.stringify(
        redactLog({
          event: { data: [{ credentials: { token: 'hidden' } }, { args: { api_key: 'hidden' } }] },
        })
      ),
      'hidden'
    )
    assert.notInclude(JSON.stringify(safeLogError(new Error('private SQL'))), 'private SQL')
    const response = await client
      .get('/api/v1/system/logs/live')
      .bearerToken(token.value!.release())
    response.assertStatus(403)
  })

  test('generates a 15-character password that satisfies the strength requirements', async ({
    assert,
  }) => {
    const password = generateInitialPassword()
    assert.lengthOf(password, 15)
    assert.match(password, /[a-z]/)
    assert.match(password, /[A-Z]/)
    assert.match(password, /\d/)
    assert.match(password, /[^A-Za-z0-9]/)
  })

  test('serializes roles at the top level of user list items', async ({ client, assert }) => {
    const role = await Role.findByOrFail('code', 'super-admin')
    const user = await User.create({
      fullName: 'List user',
      email: `list-${Date.now()}@example.com`,
      password: generateInitialPassword(),
    })
    await user.related('roles').sync([role.id])
    const token = await User.accessTokens.create(user)

    const response = await client.get('/api/v1/system/users').bearerToken(token.value!.release())
    response.assertStatus(200)
    const body = response.body() as unknown as {
      data: {
        items: Array<{ id: number; roles?: unknown[] }>
        meta: { currentPage: number; lastPage: number }
      }
    }
    const listedUser = body.data.items.find((item) => item.id === user.id)
    assert.isArray(listedUser?.roles)
    assert.equal(body.data.meta.currentPage, 1)
    assert.isAtLeast(body.data.meta.lastPage, 1)
  })

  test('rejects user role assignments with missing IDs without partially mutating users', async ({
    client,
    assert,
  }) => {
    const superAdminRole = await Role.findByOrFail('code', 'super-admin')
    const admin = await User.create({
      fullName: 'Role assignment admin',
      email: `role-assignment-admin-${Date.now()}@example.com`,
      password: generateInitialPassword(),
    })
    await admin.related('roles').sync([superAdminRole.id])
    const token = await User.accessTokens.create(admin)
    const bearerToken = token.value!.release()
    const targetRole = await Role.create({ code: `target-${Date.now()}`, name: 'Target role' })
    const target = await User.create({
      fullName: 'Original target',
      email: `role-assignment-target-${Date.now()}@example.com`,
      password: generateInitialPassword(),
    })
    await target.related('roles').sync([targetRole.id])

    const updateResponse = await client
      .put(`/api/v1/system/users/${target.id}`)
      .bearerToken(bearerToken)
      .json({ fullName: 'Changed target', email: target.email, roleIds: [999_999_999] })

    updateResponse.assertStatus(409)
    assert.equal(
      (updateResponse.body() as unknown as { message: string }).message,
      '包含不存在的角色'
    )
    const unchanged = await User.query().where('id', target.id).preload('roles').firstOrFail()
    assert.equal(unchanged.fullName, 'Original target')
    assert.deepEqual(
      unchanged.roles.map((role) => role.id),
      [targetRole.id]
    )
    assert.isNull(
      await AuditLog.query()
        .where('action', 'user.updated')
        .where('targetId', String(target.id))
        .first()
    )

    const email = `invalid-role-target-${Date.now()}@example.com`
    const createResponse = await client
      .post('/api/v1/system/users')
      .bearerToken(bearerToken)
      .json({ fullName: 'Invalid role target', email, roleIds: [999_999_999] })

    createResponse.assertStatus(409)
    assert.equal(
      (createResponse.body() as unknown as { message: string }).message,
      '包含不存在的角色'
    )
    assert.isNull(await User.findBy('email', email))
  })

  test('validates registered role permission IDs before updating role fields', async ({
    client,
    assert,
  }) => {
    const superAdminRole = await Role.findByOrFail('code', 'super-admin')
    const admin = await User.create({
      fullName: 'Role update admin',
      email: `role-update-admin-${Date.now()}@example.com`,
      password: generateInitialPassword(),
    })
    await admin.related('roles').sync([superAdminRole.id])
    const token = await User.accessTokens.create(admin)
    const bearerToken = token.value!.release()
    const role = await Role.create({ code: `role-update-${Date.now()}`, name: 'Original role' })
    const permission = await Permission.findByOrFail('code', 'dashboard:view')
    await role.related('permissions').sync([permission.id])

    const missingDescriptionCode = `missing-role-description-${Date.now()}`
    const missingDescriptionCreate = await client
      .post('/api/v1/system/roles')
      .bearerToken(bearerToken)
      .json({ code: missingDescriptionCode, name: 'Missing description' })
    missingDescriptionCreate.assertStatus(422)
    assert.isNull(await Role.findBy('code', missingDescriptionCode))

    const missingDescriptionUpdate = await client
      .put(`/api/v1/system/roles/${role.id}`)
      .bearerToken(bearerToken)
      .json({ name: 'Changed role', permissionIds: [permission.id] })
    missingDescriptionUpdate.assertStatus(422)
    const unchangedAfterMissingDescription = await Role.findOrFail(role.id)
    assert.equal(unchangedAfterMissingDescription.name, 'Original role')
    assert.isNull(unchangedAfterMissingDescription.description)

    const response = await client
      .put(`/api/v1/system/roles/${role.id}`)
      .bearerToken(bearerToken)
      .json({ name: 'Changed role', description: 'Changed', permissionIds: [999_999_999] })

    response.assertStatus(409)
    const unchanged = await Role.query().where('id', role.id).preload('permissions').firstOrFail()
    assert.equal(unchanged.name, 'Original role')
    assert.isNull(unchanged.description)
    assert.deepEqual(
      unchanged.permissions.map((item) => item.id),
      [permission.id]
    )
    assert.isNull(
      await AuditLog.query()
        .where('action', 'role.updated')
        .where('targetId', String(role.id))
        .first()
    )

    const unregisteredPermission = await Permission.create({
      code: `retired-permission-${Date.now()}:read`,
      name: 'Retired permission',
      groupName: 'Retired',
    })
    const unregisteredResponse = await client
      .put(`/api/v1/system/roles/${role.id}`)
      .bearerToken(bearerToken)
      .json({
        name: 'Changed role',
        description: 'Changed description',
        permissionIds: [unregisteredPermission.id],
      })
    unregisteredResponse.assertStatus(409)

    const code = `invalid-permission-${Date.now()}`
    const createResponse = await client
      .post('/api/v1/system/roles')
      .bearerToken(bearerToken)
      .json({
        code,
        name: 'Invalid permission role',
        description: 'Invalid permission role description',
        permissionIds: [999_999_999],
      })

    createResponse.assertStatus(409)
    assert.isNull(await Role.findBy('code', code))

    const validCode = `managed-role-${Date.now()}`
    const validCreateResponse = await client
      .post('/api/v1/system/roles')
      .bearerToken(bearerToken)
      .json({
        code: validCode,
        name: 'Managed role',
        description: 'Managed role description',
        permissionIds: [permission.id],
      })

    validCreateResponse.assertStatus(200)
    const createdRole = await Role.query()
      .where('code', validCode)
      .preload('permissions')
      .firstOrFail()
    assert.deepEqual(
      createdRole.permissions.map((item) => item.id),
      [permission.id]
    )
    assert.isNotNull(
      await AuditLog.query()
        .where('action', 'role.created')
        .where('targetId', String(createdRole.id))
        .first()
    )
  })

  test('limits delegated role and user grants to the actor effective permissions', async ({
    client,
    assert,
  }) => {
    const managerCodes = ['roles:create', 'roles:update', 'users:create', 'users:update']
    const managerPermissions = await Permission.query().whereIn('code', managerCodes)
    const managerRole = await Role.create({ code: `delegated-${Date.now()}`, name: 'Delegated' })
    await managerRole.related('permissions').sync(managerPermissions.map(({ id }) => id))
    const manager = await User.create({
      fullName: 'Delegated manager',
      email: `delegated-manager-${Date.now()}@example.com`,
      password: generateInitialPassword(),
    })
    await manager.related('roles').sync([managerRole.id])
    const token = await User.accessTokens.create(manager)
    const bearerToken = token.value!.release()

    const apiKeyCreate = await Permission.findByOrFail('code', 'api-keys:create')
    const privilegedRole = await Role.create({
      code: `privileged-${Date.now()}`,
      name: 'Privileged',
    })
    await privilegedRole.related('permissions').sync([apiKeyCreate.id])

    const forbiddenCreate = await client
      .post('/api/v1/system/roles')
      .bearerToken(bearerToken)
      .json({
        code: `forbidden-grant-${Date.now()}`,
        name: 'Forbidden grant',
        description: 'A forbidden grant role',
        permissionIds: [apiKeyCreate.id],
      })
    forbiddenCreate.assertStatus(403)

    const forbiddenUpdate = await client
      .put(`/api/v1/system/roles/${managerRole.id}`)
      .bearerToken(bearerToken)
      .json({
        name: managerRole.name,
        description: 'Manager role description',
        permissionIds: [...managerPermissions.map(({ id }) => id), apiKeyCreate.id],
      })
    forbiddenUpdate.assertStatus(403)

    const forbiddenUser = await client
      .post('/api/v1/system/users')
      .bearerToken(bearerToken)
      .json({
        fullName: 'Privileged user',
        email: `privileged-user-${Date.now()}@example.com`,
        roleIds: [privilegedRole.id],
      })
    forbiddenUser.assertStatus(403)

    const selfEscalation = await client
      .put(`/api/v1/system/users/${manager.id}`)
      .bearerToken(bearerToken)
      .json({
        fullName: manager.fullName,
        email: manager.email,
        roleIds: [managerRole.id, privilegedRole.id],
      })
    selfEscalation.assertStatus(403)

    const permittedRole = await client
      .post('/api/v1/system/roles')
      .bearerToken(bearerToken)
      .json({
        code: `permitted-${Date.now()}`,
        name: 'Permitted role',
        description: 'A permitted role description',
        permissionIds: [managerPermissions.find(({ code }) => code === 'users:create')!.id],
      })
    permittedRole.assertStatus(200)
    const createdRoleId = (permittedRole.body().data as { id: number }).id
    const permittedUser = await client
      .post('/api/v1/system/users')
      .bearerToken(bearerToken)
      .json({
        fullName: 'Permitted user',
        email: `permitted-user-${Date.now()}@example.com`,
        roleIds: [createdRoleId],
      })
    permittedUser.assertStatus(200)
    assert.equal((permittedUser.body().data as { user: { roles: unknown[] } }).user.roles.length, 1)
  })

  test('applies self role and super-admin grant protections inside the user mutation path', async ({
    client,
    assert,
  }) => {
    const updatePermission = await Permission.findByOrFail('code', 'users:update')
    const operatorRole = await Role.create({
      code: `self-operator-${Date.now()}`,
      name: 'Operator',
    })
    await operatorRole.related('permissions').sync([updatePermission.id])
    const operator = await User.create({
      fullName: 'Self role operator',
      email: `self-role-${Date.now()}@example.com`,
      password: generateInitialPassword(),
    })
    await operator.related('roles').sync([operatorRole.id])
    const operatorToken = await User.accessTokens.create(operator)

    const selfUpdate = await client
      .put(`/api/v1/system/users/${operator.id}`)
      .bearerToken(operatorToken.value!.release())
      .json({ fullName: 'Changed self', email: operator.email, roleIds: [] })

    selfUpdate.assertStatus(400)
    const unchangedOperator = await User.query()
      .where('id', operator.id)
      .preload('roles')
      .firstOrFail()
    assert.equal(unchangedOperator.fullName, 'Self role operator')
    assert.deepEqual(
      unchangedOperator.roles.map((role) => role.id),
      [operatorRole.id]
    )

    const superAdminRole = await Role.findByOrFail('code', 'super-admin')
    const admin = await User.create({
      fullName: 'Role grant admin',
      email: `role-grant-admin-${Date.now()}@example.com`,
      password: generateInitialPassword(),
    })
    await admin.related('roles').sync([superAdminRole.id])
    const adminToken = await User.accessTokens.create(admin)
    const targetRole = await Role.create({ code: `grant-target-${Date.now()}`, name: 'Target' })
    const target = await User.create({
      fullName: 'Regular role target',
      email: `role-grant-target-${Date.now()}@example.com`,
      password: generateInitialPassword(),
    })
    await target.related('roles').sync([targetRole.id])

    const grantResponse = await client
      .put(`/api/v1/system/users/${target.id}`)
      .bearerToken(adminToken.value!.release())
      .json({ fullName: 'Changed target', email: target.email, roleIds: [superAdminRole.id] })

    grantResponse.assertStatus(403)
    const unchangedTarget = await User.query().where('id', target.id).preload('roles').firstOrFail()
    assert.equal(unchangedTarget.fullName, 'Regular role target')
    assert.deepEqual(
      unchangedTarget.roles.map((role) => role.id),
      [targetRole.id]
    )
  })

  test('denies a non-super-admin from maintaining a super-admin account', async ({
    client,
    assert,
  }) => {
    const updatePermission = await Permission.findByOrFail('code', 'users:update')
    const deletePermission = await Permission.findByOrFail('code', 'users:delete')
    const operatorRole = await Role.create({ code: `operator-${Date.now()}`, name: 'Operator' })
    await operatorRole.related('permissions').sync([updatePermission.id, deletePermission.id])

    const operator = await User.create({
      fullName: 'Operator',
      email: `operator-${Date.now()}@example.com`,
      password: generateInitialPassword(),
    })
    await operator.related('roles').sync([operatorRole.id])

    const superAdminRole = await Role.findByOrFail('code', 'super-admin')
    const superAdmin = await User.create({
      fullName: 'Protected admin',
      email: `protected-${Date.now()}@example.com`,
      password: generateInitialPassword(),
    })
    await superAdmin.related('roles').sync([superAdminRole.id])
    const token = await User.accessTokens.create(operator)
    const bearerToken = token.value!.release()

    const updateResponse = await client
      .put(`/api/v1/system/users/${superAdmin.id}`)
      .bearerToken(bearerToken)
      .json({
        fullName: 'Changed admin',
        email: superAdmin.email,
        roleIds: [superAdminRole.id],
      })
    updateResponse.assertStatus(403)

    const resetResponse = await client
      .post(`/api/v1/system/users/${superAdmin.id}/reset-password`)
      .bearerToken(bearerToken)
    resetResponse.assertStatus(403)

    const deleteResponse = await client
      .delete(`/api/v1/system/users/${superAdmin.id}`)
      .bearerToken(bearerToken)
    deleteResponse.assertStatus(403)
    assert.isNotNull(await User.find(superAdmin.id))
  })

  test('keeps the permission directory read-only and protects the audit log endpoint', async ({
    client,
    assert,
  }) => {
    const superAdminRole = await Role.findByOrFail('code', 'super-admin')
    const admin = await User.create({
      fullName: 'Audit admin',
      email: `audit-admin-${Date.now()}@example.com`,
      password: generateInitialPassword(),
    })
    await admin.related('roles').sync([superAdminRole.id])
    const adminToken = await User.accessTokens.create(admin)
    const adminBearerToken = adminToken.value!.release()

    const createResponse = await client
      .post('/api/v1/system/permissions')
      .bearerToken(adminBearerToken)
    createResponse.assertStatus(404)
    const updateResponse = await client
      .put('/api/v1/system/permissions/1')
      .bearerToken(adminBearerToken)
      .json({ name: 'Changed permission', groupName: 'Changed' })
    updateResponse.assertStatus(404)
    const deleteResponse = await client
      .delete('/api/v1/system/permissions/1')
      .bearerToken(adminBearerToken)
    deleteResponse.assertStatus(404)
    assert.isNull(
      await AuditLog.query()
        .whereIn('action', ['permission.created', 'permission.updated', 'permission.deleted'])
        .where('actorUserId', admin.id)
        .first()
    )

    const readerPermission = await Permission.findByOrFail('code', 'permissions:read')
    const readerRole = await Role.create({
      code: `audit-reader-${Date.now()}`,
      name: 'Audit reader',
    })
    await readerRole.related('permissions').sync([readerPermission.id])
    const reader = await User.create({
      fullName: 'Audit reader',
      email: `audit-reader-${Date.now()}@example.com`,
      password: generateInitialPassword(),
    })
    await reader.related('roles').sync([readerRole.id])
    const readerToken = await User.accessTokens.create(reader)

    const deniedResponse = await client
      .get('/api/v1/system/audit-logs')
      .bearerToken(readerToken.value!.release())
    deniedResponse.assertStatus(403)

    const allowedResponse = await client
      .get('/api/v1/system/audit-logs')
      .bearerToken(adminBearerToken)
    allowedResponse.assertStatus(200)

    const filterId = String(Date.now())
    const filterAction = `audit.filter.${filterId}`
    const matchingLog = await AuditLog.create({
      actorUserId: admin.id,
      action: filterAction,
      targetType: 'filter_target',
      targetId: filterId,
      metadata: null,
      ipAddress: null,
      userAgent: null,
      requestId: null,
    })
    await AuditLog.create({
      actorUserId: admin.id,
      action: filterAction,
      targetType: 'unrelated_target',
      targetId: filterId,
      metadata: null,
      ipAddress: null,
      userAgent: null,
      requestId: null,
    })
    await AuditLog.create({
      actorUserId: reader.id,
      action: filterAction,
      targetType: 'filter_target',
      targetId: filterId,
      metadata: null,
      ipAddress: null,
      userAgent: null,
      requestId: null,
    })
    const fieldFilters = new URLSearchParams({
      page: '1',
      limit: '20',
      action: filterAction,
      targetType: 'filter_target',
      targetId: filterId,
      actorName: 'Audit admin',
      actorEmail: admin.email,
    })
    const fieldFilterResponse = await client
      .get(`/api/v1/system/audit-logs?${fieldFilters}`)
      .bearerToken(adminBearerToken)
    fieldFilterResponse.assertStatus(200)
    const fieldFilterItems = (
      fieldFilterResponse.body() as {
        data: { items: Array<{ id: number }>; meta: { total: number } }
      }
    ).data
    assert.deepEqual(
      fieldFilterItems.items.map((item) => item.id),
      [matchingLog.id]
    )
    assert.equal(fieldFilterItems.meta.total, 1)

    const invalidFilterResponse = await client
      .get(`/api/v1/system/audit-logs?action=${'a'.repeat(121)}`)
      .bearerToken(adminBearerToken)
    invalidFilterResponse.assertStatus(422)
  })

  test('refuses to delete a role that still owns permission grants', async ({ client, assert }) => {
    const superAdminRole = await Role.findByOrFail('code', 'super-admin')
    const admin = await User.create({
      fullName: 'Role delete admin',
      email: `role-delete-admin-${Date.now()}@example.com`,
      password: generateInitialPassword(),
    })
    await admin.related('roles').sync([superAdminRole.id])
    const token = await User.accessTokens.create(admin)
    const role = await Role.create({ code: `granted-role-${Date.now()}`, name: 'Granted role' })
    const permission = await Permission.findByOrFail('code', 'dashboard:view')
    await role.related('permissions').sync([permission.id])

    const response = await client
      .delete(`/api/v1/system/roles/${role.id}`)
      .bearerToken(token.value!.release())

    response.assertStatus(409)
    assert.isNotNull(await Role.find(role.id))
  })

  test('filters paginated management lists with named fields', async ({ client, assert }) => {
    const superAdminRole = await Role.findByOrFail('code', 'super-admin')
    const admin = await User.create({
      fullName: 'Search admin',
      email: `search-admin-${Date.now()}@example.com`,
      password: generateInitialPassword(),
    })
    await admin.related('roles').sync([superAdminRole.id])
    const token = await User.accessTokens.create(admin)
    const bearerToken = token.value!.release()
    const filterId = String(Date.now())
    const user = await User.create({
      fullName: `Filter target ${filterId}`,
      email: `filter-target-${filterId}@example.com`,
      password: generateInitialPassword(),
    })
    const userDecoy = await User.create({
      fullName: user.fullName,
      email: `filter-decoy-${filterId}@example.com`,
      password: generateInitialPassword(),
    })
    const role = await Role.create({
      code: `filter-role-${filterId}`,
      name: 'Filter role',
      description: `Filter description ${filterId}`,
    })
    await Role.create({
      code: `filter-decoy-${filterId}`,
      name: 'Filter role',
      description: 'Different description',
    })
    const permission = await Permission.findByOrFail('code', 'dashboard:view')
    await role.related('permissions').sync([permission.id])

    const userFilters = new URLSearchParams({
      fullName: `Filter target ${filterId}`,
      email: `filter-target-${filterId}`,
    })
    const userResponse = await client
      .get(`/api/v1/system/users?${userFilters}`)
      .bearerToken(bearerToken)
    userResponse.assertStatus(200)
    const userItems = (userResponse.body() as { data: { items: Array<{ id: number }> } }).data.items
    assert.isTrue(userItems.some((item) => item.id === user.id))
    assert.isFalse(userItems.some((item) => item.id === userDecoy.id))

    await user.related('roles').sync([role.id])
    const roleFilteredResponse = await client
      .get(`/api/v1/system/users?roleIds=${role.id}`)
      .bearerToken(bearerToken)
    roleFilteredResponse.assertStatus(200)
    const roleFilteredItems = (
      roleFilteredResponse.body() as { data: { items: Array<{ id: number }> } }
    ).data.items
    assert.isTrue(roleFilteredItems.some((item) => item.id === user.id))
    assert.isFalse(roleFilteredItems.some((item) => item.id === admin.id))

    const unboundChannelResponse = await client
      .get('/api/v1/system/users?channels=none')
      .bearerToken(bearerToken)
    unboundChannelResponse.assertStatus(200)
    const unboundChannelItems = (
      unboundChannelResponse.body() as { data: { items: Array<{ id: number }> } }
    ).data.items
    assert.isTrue(unboundChannelItems.some((item) => item.id === user.id))

    const roleFilters = new URLSearchParams({
      code: role.code,
      name: role.name,
      description: role.description!,
    })
    const roleResponse = await client
      .get(`/api/v1/system/roles?${roleFilters}`)
      .bearerToken(bearerToken)
    roleResponse.assertStatus(200)
    const roleItems = (roleResponse.body() as { data: { items: Array<{ id: number }> } }).data.items
    assert.isTrue(roleItems.some((item) => item.id === role.id))

    const permissionFilters = new URLSearchParams({
      code: permission.code,
      name: permission.name,
      groupName: permission.groupName,
    })
    const permissionResponse = await client
      .get(`/api/v1/system/permissions?${permissionFilters}`)
      .bearerToken(bearerToken)
    permissionResponse.assertStatus(200)
    const permissionItems = (
      permissionResponse.body() as {
        data: {
          items: Array<{
            id: number
            roles: Array<{ id: number; code: string; name: string }>
          }>
        }
      }
    ).data.items
    const permissionItem = permissionItems.find((item) => item.id === permission.id)
    assert.exists(permissionItem)
    assert.isTrue(permissionItem?.roles.some((item) => item.id === role.id))

    const unregisteredPermissionResponse = await client
      .get(`/api/v1/system/permissions?code=${encodeURIComponent(`unregistered:${filterId}`)}`)
      .bearerToken(bearerToken)
    unregisteredPermissionResponse.assertStatus(200)
    assert.isEmpty(
      (
        unregisteredPermissionResponse.body() as {
          data: { items: Array<{ id: number }> }
        }
      ).data.items
    )

    const invalidRoleQuery = await client
      .get('/api/v1/system/roles?page=0')
      .bearerToken(bearerToken)
    invalidRoleQuery.assertStatus(422)
    const invalidPermissionQuery = await client
      .get('/api/v1/system/permissions?limit=abc')
      .bearerToken(bearerToken)
    invalidPermissionQuery.assertStatus(422)
  })
})
