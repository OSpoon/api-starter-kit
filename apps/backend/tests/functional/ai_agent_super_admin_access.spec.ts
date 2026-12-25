import testUtils from '@adonisjs/core/services/test_utils'
import { test } from '@japa/runner'

import { createConfiguredAiAgentTools } from '#ai/registry/ai_agent_tool_registry'
import Permission from '#models/permission'
import Role from '#models/role'
import User from '#models/user'
import { generateInitialPassword } from '#security/user_credentials'
import { callConfiguredAiAgentMcpTool } from '#services/ai_agent_mcp_service'
import { isSuperAdminUserId } from '#services/super_admin_access'

async function createUserWithRole(roleCode: string, permissionCodes: string[] = []) {
  const role =
    (await Role.findBy('code', roleCode)) ?? (await Role.create({ code: roleCode, name: roleCode }))
  if (permissionCodes.length > 0) {
    const permissions = await Promise.all(
      permissionCodes.map((code) => Permission.findByOrFail('code', code))
    )
    await role.related('permissions').sync(permissions.map(({ id }) => id))
  }
  const user = await User.create({
    fullName: `User ${roleCode}`,
    email: `${roleCode}-${crypto.randomUUID()}@example.com`,
    password: generateInitialPassword(),
  })
  await user.related('roles').sync([role.id])
  return user
}

test.group('AI agent super-admin access for skills and MCP', (group) => {
  group.each.setup(() => testUtils.db().wrapInGlobalTransaction())

  test('denies MCP tool discovery and invocation for non-super-admin users even with agent-config permission', async ({
    assert,
  }) => {
    const operator = await createUserWithRole(`operator-${crypto.randomUUID()}`, [
      'agent-config:read',
      'agent-config:update',
    ])
    assert.isFalse(await isSuperAdminUserId(operator.id))

    const tools = await createConfiguredAiAgentTools({
      userId: operator.id,
      conversationId: 1,
      agentRunId: 'deny-mcp-test',
      capabilityMode: 'full',
    })
    assert.isFalse(tools.some((tool) => tool.name.startsWith('mcp__')))

    await assert.rejects(
      () =>
        callConfiguredAiAgentMcpTool({
          serverId: 'missing-server',
          toolName: 'read_status',
          args: {},
          userId: operator.id,
        }),
      '仅超级管理员可调用 MCP 工具'
    )
  })

  test('allows super-admin users past the MCP super-admin gate', async ({ assert }) => {
    const superAdmin = await createUserWithRole('super-admin')
    assert.isTrue(await isSuperAdminUserId(superAdmin.id))

    try {
      await callConfiguredAiAgentMcpTool({
        serverId: 'missing-server',
        toolName: 'read_status',
        args: {},
        userId: superAdmin.id,
      })
      assert.fail('Expected missing MCP server lookup error')
    } catch (error) {
      assert.notEqual(error instanceof Error ? error.message : '', '仅超级管理员可调用 MCP 工具')
    }
  })
})
