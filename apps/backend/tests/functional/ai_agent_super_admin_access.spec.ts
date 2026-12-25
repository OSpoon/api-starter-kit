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

  test('denies MCP tool registration, invocation, and HTTP management routes for non-super-admin users even with agent-config permissions', async ({
    client,
    assert,
  }) => {
    const operator = await createUserWithRole(`operator-${crypto.randomUUID()}`, [
      'agent-config:read',
      'agent-config:update',
    ])
    const accessToken = await User.accessTokens.create(operator)
    const token = accessToken.value!.release()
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

    const deniedResponses = await Promise.all([
      client.get('/api/v1/system/agent-config/mcp-servers').bearerToken(token),
      client.get('/api/v1/system/agent-config/mcp-servers/configuration').bearerToken(token),
      client
        .put('/api/v1/system/agent-config/mcp-servers/configuration')
        .bearerToken(token)
        .json({ mcpServers: {} }),
      client.post('/api/v1/system/agent-config/mcp-servers/missing/discover').bearerToken(token),
      client.get('/api/v1/system/agent-config/skills').bearerToken(token),
      client
        .post('/api/v1/system/agent-config/skills')
        .bearerToken(token)
        .json({ source: 'owner/repo' }),
      client.delete('/api/v1/system/agent-config/skills/sample').bearerToken(token),
    ])
    for (const response of deniedResponses) {
      response.assertStatus(403)
    }
  })

  test('allows super-admin users past MCP and skills HTTP and runtime gates', async ({
    client,
    assert,
  }) => {
    const superAdmin = await createUserWithRole('super-admin')
    const accessToken = await User.accessTokens.create(superAdmin)
    const token = accessToken.value!.release()
    assert.isTrue(await isSuperAdminUserId(superAdmin.id))

    const mcpList = await client.get('/api/v1/system/agent-config/mcp-servers').bearerToken(token)
    mcpList.assertStatus(200)
    const skillsList = await client.get('/api/v1/system/agent-config/skills').bearerToken(token)
    skillsList.assertStatus(200)
    const discover = await client
      .post('/api/v1/system/agent-config/mcp-servers/missing/discover')
      .bearerToken(token)
    assert.notEqual(discover.status(), 403)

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
