import { Bouncer } from '@adonisjs/bouncer'
import testUtils from '@adonisjs/core/services/test_utils'
import { test } from '@japa/runner'

import { access } from '#abilities/main'
import Role from '#models/role'
import User from '#models/user'
import { generateInitialPassword } from '#security/user_credentials'
import { permissionCatalogCodes } from '#services/permission_catalog'

const EXPECTED_ROLE_PERMISSIONS: Record<string, readonly string[]> = {
  admin: permissionCatalogCodes,
  'agent-operator': [
    'dashboard:view',
    'knowledge:read',
    'knowledge:manage',
    'agent-config:read',
    'agent-config:update',
    'im-config:read',
    'im-config:update',
    'ai-usage:read',
    'ai-automations:read',
    'ai-automations:manage',
    'ai-automations:run',
  ],
  auditor: [
    'dashboard:view',
    'system-status:read',
    'audit-logs:read',
    'backend-logs:read',
    'ai-usage:read',
    'users:read',
    'roles:read',
    'permissions:read',
    'api-keys:read',
    'knowledge:read',
    'agent-config:read',
    'im-config:read',
    'ai-automations:read',
    'mail-config:read',
  ],
  member: ['dashboard:view', 'knowledge:read'],
}

async function createUserForRole(roleCode: string) {
  const role = await Role.findByOrFail('code', roleCode)
  const user = await User.create({
    fullName: `Role test ${roleCode}`,
    email: `${roleCode}-${crypto.randomUUID()}@example.com`,
    password: generateInitialPassword(),
  })
  await user.related('roles').sync([role.id])
  return user
}

test.group('built-in general roles', (group) => {
  group.each.setup(() => testUtils.db().wrapInGlobalTransaction())

  test('seeds general starter roles as editable while keeping system roles protected', async ({
    assert,
  }) => {
    for (const [code, expectedPermissions] of Object.entries(EXPECTED_ROLE_PERMISSIONS)) {
      const role = await Role.query().where('code', code).preload('permissions').firstOrFail()
      assert.isFalse(role.isSystem, `Expected ${code} to be editable (isSystem=false)`)
      assert.sameMembers(
        role.permissions.map((permission) => permission.code),
        [...expectedPermissions],
        `Unexpected permission set for ${code}`
      )
    }

    const superAdmin = await Role.findByOrFail('code', 'super-admin')
    assert.isTrue(superAdmin.isSystem, 'Expected super-admin to stay protected (isSystem=true)')
    assert.isNull(await Role.findBy('code', 'channel-guest'))
    assert.isNull(await User.findBy('email', 'channel-guest@internal.invalid'))
  })

  test('enforces least-privilege allow and deny boundaries for each starter role', async ({
    client,
    assert,
  }) => {
    const admin = await createUserForRole('admin')
    const adminBouncer = new Bouncer(() => admin, { access })
    assert.isTrue(await adminBouncer.allows('access', 'users:delete'))
    assert.isTrue(await adminBouncer.allows('access', 'mail-config:update'))
    assert.isTrue(await adminBouncer.allows('access', 'agent-config:update'))
    // admin still cannot bypass middleware.superAdmin() on MCP/skills management routes
    const adminAccessToken = await User.accessTokens.create(admin)
    const adminToken = adminAccessToken.value!.release()
    const mcpDenied = await client
      .get('/api/v1/system/agent-config/mcp-servers')
      .bearerToken(adminToken)
    mcpDenied.assertStatus(403)
    const skillsDenied = await client
      .get('/api/v1/system/agent-config/skills')
      .bearerToken(adminToken)
    skillsDenied.assertStatus(403)

    const operator = await createUserForRole('agent-operator')
    const operatorBouncer = new Bouncer(() => operator, { access })
    assert.isTrue(await operatorBouncer.allows('access', 'knowledge:manage'))
    assert.isTrue(await operatorBouncer.allows('access', 'agent-config:update'))
    assert.isTrue(await operatorBouncer.allows('access', 'im-config:update'))
    assert.isTrue(await operatorBouncer.allows('access', 'ai-automations:run'))
    assert.isFalse(await operatorBouncer.allows('access', 'users:read'))
    assert.isFalse(await operatorBouncer.allows('access', 'roles:update'))
    assert.isFalse(await operatorBouncer.allows('access', 'audit-logs:read'))
    assert.isFalse(await operatorBouncer.allows('access', 'backend-logs:read'))
    assert.isFalse(await operatorBouncer.allows('access', 'mail-config:read'))
    assert.isFalse(await operatorBouncer.allows('access', 'api-keys:read'))

    const auditor = await createUserForRole('auditor')
    const auditorBouncer = new Bouncer(() => auditor, { access })
    assert.isTrue(await auditorBouncer.allows('access', 'audit-logs:read'))
    assert.isTrue(await auditorBouncer.allows('access', 'backend-logs:read'))
    assert.isTrue(await auditorBouncer.allows('access', 'system-status:read'))
    assert.isTrue(await auditorBouncer.allows('access', 'users:read'))
    assert.isTrue(await auditorBouncer.allows('access', 'ai-usage:read'))
    for (const writeCode of [
      'users:create',
      'users:update',
      'users:delete',
      'roles:create',
      'roles:update',
      'roles:delete',
      'api-keys:create',
      'api-keys:update',
      'api-keys:delete',
      'knowledge:manage',
      'agent-config:update',
      'im-config:update',
      'ai-automations:manage',
      'ai-automations:run',
      'mail-config:update',
    ]) {
      assert.isFalse(
        await auditorBouncer.allows('access', writeCode),
        `auditor denied ${writeCode}`
      )
    }

    const member = await createUserForRole('member')
    const memberBouncer = new Bouncer(() => member, { access })
    assert.isTrue(await memberBouncer.allows('access', 'dashboard:view'))
    assert.isTrue(await memberBouncer.allows('access', 'knowledge:read'))
    for (const deniedCode of [
      'knowledge:manage',
      'ai-usage:read',
      'agent-config:read',
      'users:read',
      'audit-logs:read',
      'backend-logs:read',
    ]) {
      assert.isFalse(
        await memberBouncer.allows('access', deniedCode),
        `member denied ${deniedCode}`
      )
    }
  })

  test('allows super-admin to edit starter roles through the management API', async ({
    client,
    assert,
  }) => {
    const superAdmin = await createUserForRole('super-admin')
    const accessToken = await User.accessTokens.create(superAdmin)
    const token = accessToken.value!.release()
    const member = await Role.query().where('code', 'member').preload('permissions').firstOrFail()

    const updated = await client
      .put(`/api/v1/system/roles/${member.id}`)
      .bearerToken(token)
      .json({
        name: '普通成员（已调整）',
        description: member.description,
        permissionIds: member.permissions.map((permission) => permission.id),
      })
    updated.assertStatus(200)
    assert.equal(
      (updated.body() as { name?: string; data?: { name?: string } }).data?.name ??
        (updated.body() as { name?: string }).name,
      '普通成员（已调整）'
    )
  })
})
