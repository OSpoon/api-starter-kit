import crypto from 'node:crypto'

import testUtils from '@adonisjs/core/services/test_utils'
import { canAutoApprove } from '@api-starter-kit/ai-chat-contract/approval'
import openapi from '@foadonis/openapi/services/main'
import { test } from '@japa/runner'
import { DateTime } from 'luxon'

import { summarizeConfirmedToolResult } from '#ai/chat/confirmed_tool_result_summary'
import {
  aiAgentActionNames,
  executeAiAgentActionImmediately,
  genericProposalActionNames,
  getAiAgentAction,
} from '#ai/core/ai_agent_action_registry'
import {
  attachAgentRunConfirmations,
  findPendingConfirmationTool,
  hasConfirmedToolAction,
  listCancelledToolConfirmations,
  listConversationConfirmations,
  proposeAiAgentAction,
} from '#ai/core/ai_agent_confirmation'
import {
  getOpenApiAgentOperations,
  validateOpenApiAgentInput,
} from '#ai/registry/ai_agent_openapi_tool_registry'
import {
  createAiAgentTools,
  createConfiguredAiAgentTools,
} from '#ai/registry/ai_agent_tool_registry'
import {
  claimAiAgentConversation,
  releaseAiAgentConversation,
} from '#ai/runtime/ai_agent_run_registry'
import AiAgentConfirmation from '#models/ai_agent_confirmation'
import AiChatConversation from '#models/ai_chat_conversation'
import AiChatMessage from '#models/ai_chat_message'
import AuditLog from '#models/audit_log'
import Permission from '#models/permission'
import Role from '#models/role'
import User from '#models/user'
import { generateInitialPassword } from '#security/user_credentials'
import {
  getAiAgentToolSettings,
  updateAiAgentToolSettings,
} from '#services/ai_agent_configuration_service'
import { getAiIntegrationUser } from '#services/channel_guest_principal'
import { getKnowledgeProvider, resetKnowledgeProviderForTests } from '#services/knowledge_provider'

async function createConfirmation(user: User, existingConversation?: AiChatConversation) {
  const conversation =
    existingConversation ??
    (await AiChatConversation.create({ userId: user.id, title: 'Disable user' }))
  const message = await AiChatMessage.create({
    conversationId: conversation.id,
    role: 'assistant',
    content: 'A confirmation is required.',
  })
  const target = await User.create({
    fullName: 'Target',
    email: crypto.randomUUID() + '@example.com',
    password: generateInitialPassword(),
  })
  const confirmation = await AiAgentConfirmation.create({
    conversationId: conversation.id,
    assistantMessageId: message.id,
    requestedByUserId: user.id,
    agentRunId: crypto.randomUUID(),
    action: 'disable_user',
    targetType: 'user',
    targetId: String(target.id),
    targetSummary: { name: target.fullName },
    payload: { userId: target.id },
    status: 'pending',
    expiresAt: DateTime.now().plus({ minutes: 5 }),
  })
  message.runtimeDetails = [
    {
      kind: 'tool',
      name: 'system_management_change',
      state: 'done',
      callId: `disable-user-${confirmation.id}`,
      phase: 'awaiting_confirmation',
      message: '等待用户确认后执行',
      detail: { action: confirmation.action, confirmationId: confirmation.id },
    },
  ]
  await message.save()

  return { target, confirmation, conversation }
}

async function createDisableUserConfirmation(actor: User, target: User) {
  const conversation = await AiChatConversation.create({ userId: actor.id, title: 'Disable admin' })
  const message = await AiChatMessage.create({
    conversationId: conversation.id,
    role: 'assistant',
    content: 'A confirmation is required.',
  })
  const confirmation = await AiAgentConfirmation.create({
    conversationId: conversation.id,
    assistantMessageId: message.id,
    requestedByUserId: actor.id,
    agentRunId: crypto.randomUUID(),
    action: 'disable_user',
    targetType: 'user',
    targetId: String(target.id),
    targetSummary: { fullName: target.fullName, email: target.email },
    payload: { userId: target.id },
    status: 'pending',
    expiresAt: DateTime.now().plus({ minutes: 5 }),
  })
  return { confirmation, conversation }
}

test.group('AI agent confirmations', (group) => {
  group.each.setup(() => testUtils.db().wrapInGlobalTransaction())

  test('documents conversation approval mode in the generated OpenAPI contract', async ({
    assert,
  }) => {
    const document = await openapi.buildDocument()
    const operation = document.paths['/api/v1/ai-chat/conversations/{id}/approval-mode']?.patch

    if (!operation) throw new Error('Conversation approval mode is missing from OpenAPI')
    assert.include(JSON.stringify(operation.security), 'bearerAuth')
    assert.include(JSON.stringify(operation.parameters), 'id')
    assert.include(JSON.stringify(operation.requestBody), 'approvalMode')
    assert.include(JSON.stringify(operation.responses['200']), 'sessionAutoApprovalGranted')
    assert.isDefined(operation.responses['404'])
    assert.isDefined(operation.responses['422'])
  })

  test('classifies registered action impact on the server', ({ assert }) => {
    for (const action of aiAgentActionNames) {
      assert.isNotNull(getAiAgentAction(action), `Missing action registration: ${action}`)
    }
    assert.notInclude(genericProposalActionNames, 'create_api_key')
    assert.include(genericProposalActionNames, 'create_user')
    assert.notInclude(aiAgentActionNames, 'create_permission')
    assert.notInclude(aiAgentActionNames, 'update_permission')
    assert.notInclude(aiAgentActionNames, 'delete_permission')
    assert.isNull(getAiAgentAction('revoke_api_key'))
    assert.isNull(getAiAgentAction('delete_api_key'))
    assert.isNull(getAiAgentAction('create_api_key'))
  })

  test('matches one pending confirmation tool without action metadata but avoids ambiguous matches', ({
    assert,
  }) => {
    const pendingTool = {
      kind: 'tool' as const,
      name: 'openapi_get_get_api_v1_system_users',
      state: 'done' as const,
      phase: 'awaiting_confirmation',
      callId: 'query-call',
      detail: {},
    }
    const otherPendingTool = { ...pendingTool, callId: 'other-call' }

    assert.equal(findPendingConfirmationTool([pendingTool], 42, 'call_builtin_tool'), pendingTool)
    assert.isUndefined(
      findPendingConfirmationTool([pendingTool, otherPendingTool], 42, 'call_builtin_tool')
    )
    assert.isUndefined(
      findPendingConfirmationTool(
        [{ ...pendingTool, detail: { confirmationId: 7 } }],
        42,
        'call_builtin_tool'
      )
    )
    const actionTool = { ...pendingTool, detail: { action: 'call_builtin_tool' } }
    const otherActionTool = { ...otherPendingTool, detail: { action: 'call_builtin_tool' } }
    assert.isUndefined(
      findPendingConfirmationTool([actionTool, otherActionTool], 42, 'call_builtin_tool')
    )
  })

  test('keeps a completed tool result when a sibling confirmation is cancelled', async ({
    assert,
  }) => {
    const user = await User.create({
      fullName: 'Mixed tool confirmation user',
      email: `mixed-tool-confirmation-${Date.now()}@example.com`,
      password: generateInitialPassword(),
    })
    const conversation = await AiChatConversation.create({ userId: user.id, title: 'Mixed tools' })
    const message = await AiChatMessage.create({
      conversationId: conversation.id,
      role: 'assistant',
      content: '正在等待确认。',
    })
    const confirmations = await Promise.all(
      (['confirmed', 'cancelled'] as const).map((status) =>
        AiAgentConfirmation.create({
          conversationId: conversation.id,
          assistantMessageId: message.id,
          requestedByUserId: user.id,
          agentRunId: crypto.randomUUID(),
          action: 'call_mcp_tool',
          targetType: 'mcp_tool',
          targetId: status,
          targetSummary: { name: 'system-info', toolName: `get_${status}_tool` },
          payload: {},
          status,
          expiresAt: DateTime.now().plus({ minutes: 5 }),
        })
      )
    )
    const input = {
      assistantMessageId: message.id,
      conversationId: conversation.id,
      userId: user.id,
    }

    assert.isTrue(await hasConfirmedToolAction(input))
    const cancelledConfirmations = await listCancelledToolConfirmations(input)
    assert.deepEqual(
      cancelledConfirmations.map((item) => item.id),
      [confirmations[1].id]
    )
    assert.isEmpty(await listConversationConfirmations(conversation.id, user.id))
  })

  test('hides MCP tool names and arguments from the confirmation presentation', async ({
    assert,
  }) => {
    const user = await User.create({
      fullName: 'MCP presentation user',
      email: `mcp-presentation-${Date.now()}@example.com`,
      password: generateInitialPassword(),
    })
    const conversation = await AiChatConversation.create({ userId: user.id, title: 'MCP tool' })
    const message = await AiChatMessage.create({
      conversationId: conversation.id,
      role: 'assistant',
      content: 'Waiting for approval.',
    })
    await AiAgentConfirmation.create({
      conversationId: conversation.id,
      assistantMessageId: message.id,
      requestedByUserId: user.id,
      agentRunId: crypto.randomUUID(),
      action: 'call_mcp_tool',
      targetType: 'mcp_server_tool',
      targetId: 'system-info:get_memory_info_tool',
      targetSummary: { name: 'system-info', toolName: 'get_memory_info_tool' },
      payload: {
        toolName: 'get_memory_info_tool',
        parameterSummary: [{ name: 'limit', type: 'number' }],
      },
      status: 'pending',
      expiresAt: DateTime.now().plus({ minutes: 5 }),
    })

    const [confirmation] = await listConversationConfirmations(conversation.id, user.id)

    assert.isDefined(confirmation)
    assert.equal(confirmation.presentation.summary, '请确认调用 MCP 服务“system-info”。')
    assert.isNull(confirmation.presentation.targetLabel)
    assert.isEmpty(confirmation.presentation.changes)
    assert.equal(confirmation.presentation.impactLabel, '')
  })

  test('appends the confirmed tool reply to the original assistant message', async ({ assert }) => {
    const user = await User.create({
      fullName: 'Confirmed tool result user',
      email: `confirmed-tool-result-${Date.now()}@example.com`,
      password: generateInitialPassword(),
    })
    const conversation = await AiChatConversation.create({ userId: user.id, title: 'Tool result' })
    const assistantMessage = await AiChatMessage.create({
      conversationId: conversation.id,
      role: 'assistant',
      content: '正在等待确认。',
    })
    const events: Array<{ event: string; data: unknown }> = []

    const result = await summarizeConfirmedToolResult({
      ctx: {} as never,
      conversation,
      assistantMessage,
      userId: user.id,
      result: { agentToolName: 'search_knowledge', agentToolResult: '' },
      onEvent: (event, data) => {
        events.push({ event, data })
      },
    })

    assert.include(result.reply, '操作已完成，但暂时没有可展示的结果。')
    assert.equal(result.message.id, assistantMessage.id)
    const savedMessage = await AiChatMessage.findOrFail(assistantMessage.id)
    assert.include(savedMessage.content, '正在等待确认。\n\n')
    assert.include(savedMessage.content, result.reply)
    assert.deepInclude(events[0], { event: 'delta', data: { content: '\n\n' + result.reply } })
    assert.notInclude(
      events.map(({ event }) => event),
      'assistant_segment_start'
    )
  })

  test('does not expose tool errors when a stopped turn cannot be summarized', async ({
    assert,
  }) => {
    const user = await User.create({
      fullName: 'Stopped tool result user',
      email: `stopped-tool-result-${Date.now()}@example.com`,
      password: generateInitialPassword(),
    })
    const conversation = await AiChatConversation.create({ userId: user.id, title: 'Tool result' })
    const assistantMessage = await AiChatMessage.create({
      conversationId: conversation.id,
      role: 'assistant',
      content: '',
    })
    const controller = new AbortController()
    controller.abort()

    const result = await summarizeConfirmedToolResult({
      ctx: {} as never,
      conversation,
      assistantMessage,
      userId: user.id,
      result: { toolExecutionError: 'raw MCP error details' },
      signal: controller.signal,
    })

    assert.equal(result.reply, '本次回复已停止')
    assert.notInclude(result.message.content, 'raw MCP error details')
    assert.notInclude(result.message.content, '查看运行详情')
  })

  test('refuses legacy proposals to mutate the internal integration account', async ({
    assert,
  }) => {
    const superAdminRole = await Role.findByOrFail('code', 'super-admin')
    const admin = await User.create({
      fullName: 'Internal user action admin',
      email: `internal-user-action-${Date.now()}@example.com`,
      password: generateInitialPassword(),
    })
    await admin.related('roles').sync([superAdminRole.id])
    const internalUser = await getAiIntegrationUser()
    const conversation = await AiChatConversation.create({
      userId: admin.id,
      title: 'Protect internal integration user',
    })
    const changes = [
      { action: 'reset_user_password', input: { email: internalUser.email } },
      { action: 'disable_user', input: { email: internalUser.email } },
      { action: 'enable_user', input: { email: internalUser.email } },
      {
        action: 'update_user',
        input: { email: internalUser.email, fullName: internalUser.fullName, roleIds: [] },
      },
      { action: 'delete_user', input: { email: internalUser.email } },
    ] as const

    for (const change of changes) {
      await assert.rejects(
        () =>
          proposeAiAgentAction({
            action: change.action,
            actionInput: change.input,
            conversationId: conversation.id,
            userId: admin.id,
            agentRunId: crypto.randomUUID(),
          }),
        /系统内部用户不可管理/
      )
    }

    assert.isNull(
      await AiAgentConfirmation.query().where('conversationId', conversation.id).first()
    )
    assert.isNotNull(await User.find(internalUser.id))
  })

  test('rechecks the internal user restriction when an AI action is confirmed', async ({
    client,
    assert,
  }) => {
    const superAdminRole = await Role.findByOrFail('code', 'super-admin')
    const admin = await User.create({
      fullName: 'Internal user confirmation admin',
      email: `internal-user-confirm-${Date.now()}@example.com`,
      password: generateInitialPassword(),
    })
    await admin.related('roles').sync([superAdminRole.id])
    const token = await User.accessTokens.create(admin)
    const internalUser = await getAiIntegrationUser()
    const conversation = await AiChatConversation.create({
      userId: admin.id,
      title: 'Revalidate protected user',
    })
    const message = await AiChatMessage.create({
      conversationId: conversation.id,
      role: 'assistant',
      content: 'A protected user action confirmation.',
    })
    const confirmation = await AiAgentConfirmation.create({
      conversationId: conversation.id,
      assistantMessageId: message.id,
      requestedByUserId: admin.id,
      agentRunId: crypto.randomUUID(),
      action: 'delete_user',
      targetType: 'user',
      targetId: String(internalUser.id),
      targetSummary: { fullName: internalUser.fullName, email: internalUser.email },
      payload: { userId: internalUser.id },
      status: 'pending',
      expiresAt: DateTime.now().plus({ minutes: 5 }),
    })

    const response = await client
      .post(
        `/api/v1/ai-chat/conversations/${conversation.id}/confirmations/${confirmation.id}/confirm`
      )
      .bearerToken(token.value!.release())

    response.assertStatus(409)
    assert.isNotNull(await User.find(internalUser.id))
    const failedConfirmation = await AiAgentConfirmation.findOrFail(confirmation.id)
    assert.equal(failedConfirmation.status, 'failed')
  })

  test('rechecks self-role and super-admin protections through the shared AI mutation service', async ({
    client,
    assert,
  }) => {
    const updatePermission = await Permission.findByOrFail('code', 'users:update')
    const operatorRole = await Role.create({
      code: `ai-role-operator-${Date.now()}`,
      name: 'AI operator',
    })
    await operatorRole.related('permissions').sync([updatePermission.id])
    const operator = await User.create({
      fullName: 'AI role operator',
      email: `ai-role-operator-${Date.now()}@example.com`,
      password: generateInitialPassword(),
    })
    await operator.related('roles').sync([operatorRole.id])
    const token = await User.accessTokens.create(operator)
    const superAdminRole = await Role.findByOrFail('code', 'super-admin')
    const protectedAdmin = await User.create({
      fullName: 'AI protected admin',
      email: `ai-protected-admin-${Date.now()}@example.com`,
      password: generateInitialPassword(),
    })
    await protectedAdmin.related('roles').sync([superAdminRole.id])
    const conversation = await AiChatConversation.create({
      userId: operator.id,
      title: 'Shared role protections',
    })
    const agentRunId = crypto.randomUUID()
    const selfProposal = await proposeAiAgentAction({
      action: 'update_user',
      actionInput: {
        userId: operator.id,
        fullName: operator.fullName,
        email: operator.email,
        roleIds: [],
      },
      conversationId: conversation.id,
      userId: operator.id,
      agentRunId,
    })
    assert.equal(selfProposal.action, 'update_user')
    const selfResponse = await client
      .post(
        `/api/v1/ai-chat/conversations/${conversation.id}/confirmations/${selfProposal.id}/confirm`
      )
      .bearerToken(token.value!.release())
    selfResponse.assertStatus(409)
    const unchangedOperator = await User.query()
      .where('id', operator.id)
      .preload('roles')
      .firstOrFail()
    assert.equal(unchangedOperator.roles[0]?.id, operatorRole.id)

    await assert.rejects(
      () =>
        proposeAiAgentAction({
          action: 'update_user',
          actionInput: {
            userId: protectedAdmin.id,
            fullName: protectedAdmin.fullName,
            email: protectedAdmin.email,
            roleIds: [],
          },
          conversationId: conversation.id,
          userId: operator.id,
          agentRunId,
        }),
      /仅超级管理员可以维护超级管理员账户/
    )
    assert.isNull(
      await AiAgentConfirmation.query()
        .where('conversation_id', conversation.id)
        .where('target_id', String(protectedAdmin.id))
        .first()
    )
    const unchangedAdmin = await User.query()
      .where('id', protectedAdmin.id)
      .preload('roles')
      .firstOrFail()
    assert.deepEqual(
      unchangedAdmin.roles.map((role) => role.id),
      [superAdminRole.id]
    )
  })

  test('does not expose API Key operations as dedicated tools', async ({ assert }) => {
    const tools = createAiAgentTools({
      userId: 1,
      conversationId: 1,
      agentRunId: crypto.randomUUID(),
    })
    const names = tools.map(({ name }) => name)
    assert.notInclude(names, 'create_api_key')
    assert.notInclude(names, 'revoke_api_key')
    assert.notInclude(names, 'delete_api_key')
    assert.notInclude(names, 'system_management_change')
  })

  test('creates a role only with permissions the operator is allowed to grant', async ({
    client,
    assert,
  }) => {
    const rolesCreate = await Permission.findByOrFail('code', 'roles:create')
    const apiKeysCreate = await Permission.findByOrFail('code', 'api-keys:create')
    const operatorRole = await Role.create({
      code: `agent-role-operator-${Date.now()}`,
      name: 'AI role operator',
    })
    await operatorRole.related('permissions').sync([rolesCreate.id, apiKeysCreate.id])
    const user = await User.create({
      fullName: 'Agent role operator',
      email: `agent-role-create-${Date.now()}@example.com`,
      password: generateInitialPassword(),
    })
    await user.related('roles').sync([operatorRole.id])
    const token = await User.accessTokens.create(user)
    const conversation = await AiChatConversation.create({
      userId: user.id,
      title: 'Create configured role',
    })
    const assistantMessage = await AiChatMessage.create({
      conversationId: conversation.id,
      role: 'assistant',
      content: '',
    })
    const code = `agent-configured-${Date.now()}`
    const missingDescriptionCode = `agent-missing-description-${Date.now()}`
    await assert.rejects(
      () =>
        proposeAiAgentAction({
          action: 'create_role',
          actionInput: {
            code: missingDescriptionCode,
            name: 'Missing description',
            permissionIds: [],
          },
          conversationId: conversation.id,
          userId: user.id,
          agentRunId: crypto.randomUUID(),
        }),
      /description/
    )
    assert.isNull(await Role.findBy('code', missingDescriptionCode))
    const proposal = await proposeAiAgentAction({
      action: 'create_role',
      actionInput: {
        code,
        name: 'Agent configured role',
        description: 'An AI-created role',
        permissionIds: [apiKeysCreate.id],
      },
      conversationId: conversation.id,
      userId: user.id,
      agentRunId: crypto.randomUUID(),
    })

    assert.equal(proposal.action, 'create_role')
    const confirmation = await AiAgentConfirmation.findOrFail(proposal.id)
    confirmation.assistantMessageId = assistantMessage.id
    await confirmation.save()
    const response = await client
      .post(`/api/v1/ai-chat/conversations/${conversation.id}/confirmations/${proposal.id}/confirm`)
      .bearerToken(token.value!.release())
    response.assertStatus(200)

    const role = await Role.query().where('code', code).preload('permissions').firstOrFail()
    assert.deepEqual(
      role.permissions.map(({ id }) => id),
      [apiKeysCreate.id]
    )
  })

  test('does not let role or user proposals grant permissions the operator lacks', async ({
    assert,
  }) => {
    const rolesCreate = await Permission.findByOrFail('code', 'roles:create')
    const usersCreate = await Permission.findByOrFail('code', 'users:create')
    const apiKeysCreate = await Permission.findByOrFail('code', 'api-keys:create')
    const operatorRole = await Role.create({
      code: `agent-limited-operator-${Date.now()}`,
      name: 'AI limited operator',
    })
    await operatorRole.related('permissions').sync([rolesCreate.id, usersCreate.id])
    const targetRole = await Role.create({
      code: `agent-elevated-target-${Date.now()}`,
      name: 'Elevated target role',
    })
    await targetRole.related('permissions').sync([apiKeysCreate.id])
    const user = await User.create({
      fullName: 'Limited AI operator',
      email: `agent-limited-${Date.now()}@example.com`,
      password: generateInitialPassword(),
    })
    await user.related('roles').sync([operatorRole.id])
    const conversation = await AiChatConversation.create({
      userId: user.id,
      title: 'Reject permission escalation',
    })
    await assert.rejects(
      () =>
        proposeAiAgentAction({
          action: 'create_role',
          actionInput: {
            code: `agent-forbidden-role-${Date.now()}`,
            name: 'Forbidden role',
            description: 'A forbidden role',
            permissionIds: [apiKeysCreate.id],
          },
          conversationId: conversation.id,
          userId: user.id,
          agentRunId: crypto.randomUUID(),
        }),
      /只能授予自己拥有的权限/
    )
    await assert.rejects(
      () =>
        proposeAiAgentAction({
          action: 'create_user',
          actionInput: {
            fullName: 'Forbidden user',
            email: `agent-forbidden-user-${Date.now()}@example.com`,
            roleIds: [targetRole.id],
          },
          conversationId: conversation.id,
          userId: user.id,
          agentRunId: crypto.randomUUID(),
        }),
      /只能授予自己拥有的权限/
    )
    assert.isNull(
      await AiAgentConfirmation.query().where('conversation_id', conversation.id).first()
    )
  })

  test('reuses a pending proposal when the same agent run retries an action', async ({
    assert,
  }) => {
    const superAdminRole = await Role.findByOrFail('code', 'super-admin')
    const user = await User.create({
      fullName: 'Idempotent proposal admin',
      email: `idempotent-proposal-${Date.now()}@example.com`,
      password: generateInitialPassword(),
    })
    await user.related('roles').sync([superAdminRole.id])
    const conversation = await AiChatConversation.create({
      userId: user.id,
      title: 'Idempotent action',
    })
    const target = await User.create({
      fullName: 'Target',
      email: crypto.randomUUID() + '@example.com',
      password: generateInitialPassword(),
    })
    const input = {
      action: 'disable_user',
      actionInput: { userId: target.id },
      conversationId: conversation.id,
      userId: user.id,
      agentRunId: crypto.randomUUID(),
    }

    const first = await proposeAiAgentAction(input)
    const retry = await proposeAiAgentAction(input)

    assert.equal(retry.id, first.id)
    assert.equal(retry.impact, 'destructive')
    assert.equal(first.presentation.summary, '请确认是否执行以下操作。')
    assert.deepInclude(first.presentation.changes, {
      label: '账号状态',
      value: '停用（待确认）',
    })
    assert.lengthOf(await AiAgentConfirmation.query().where('agent_run_id', input.agentRunId), 1)
  })

  test('labels OpenAPI GET confirmations by their actual API operation', async ({ assert }) => {
    const superAdminRole = await Role.findByOrFail('code', 'super-admin')
    const user = await User.create({
      fullName: 'Confirmation type admin',
      email: `confirmation-type-${Date.now()}@example.com`,
      password: generateInitialPassword(),
    })
    await user.related('roles').sync([superAdminRole.id])
    const conversation = await AiChatConversation.create({
      userId: user.id,
      title: 'Tool type confirmation',
    })
    const settings = await getAiAgentToolSettings()
    await updateAiAgentToolSettings(settings, {
      enabled: true,
      methodModes: {
        GET: 'confirm',
        POST: 'confirm',
        PUT: 'confirm',
        PATCH: 'confirm',
        DELETE: 'disabled',
      },
    })
    const operations = await getOpenApiAgentOperations()
    const operation = operations.find(
      (item) => item.method === 'GET' && item.path === '/api/v1/system/users'
    )
    if (!operation) throw new Error('Expected the protected system users GET operation')
    const apiConfirmation = await proposeAiAgentAction({
      action: 'call_builtin_tool',
      actionInput: {
        toolName: operation.name,
        arguments: { query: { page: 1 } },
      },
      conversationId: conversation.id,
      userId: user.id,
      agentRunId: crypto.randomUUID(),
    })
    assert.equal(apiConfirmation.presentation.title, '确认调用工具')
    assert.equal(apiConfirmation.presentation.summary, '请确认执行以下操作：分页获取用户。')
    assert.isNull(apiConfirmation.presentation.targetLabel)
    assert.isEmpty(apiConfirmation.presentation.changes)
    assert.equal(apiConfirmation.presentation.impactLabel, '')
  })

  test('confirms a proposed user suspension only for an authorized owner', async ({
    client,
    assert,
  }) => {
    const superAdminRole = await Role.findByOrFail('code', 'super-admin')
    const user = await User.create({
      fullName: 'Confirmation admin',
      email: `confirmation-admin-${Date.now()}@example.com`,
      password: generateInitialPassword(),
    })
    await user.related('roles').sync([superAdminRole.id])
    const token = await User.accessTokens.create(user)
    const { target, confirmation, conversation } = await createConfirmation(user)

    const response = await client
      .post(
        `/api/v1/ai-chat/conversations/${conversation.id}/confirmations/${confirmation.id}/confirm`
      )
      .bearerToken(token.value!.release())

    response.assertStatus(200)
    const responseData = response.body().data as {
      message: { id: number; content: string }
      presentation: { summary: string; changes: Array<{ label: string; value: string }> }
    }
    const responseMessage = responseData.message
    assert.equal(responseData.presentation.summary, '操作已执行。')
    assert.deepInclude(responseData.presentation.changes, {
      label: '账号状态',
      value: '停用（已执行）',
    })
    assert.equal(responseMessage.id, confirmation.assistantMessageId)
    assert.include(responseMessage.content, '用户')
    assert.include(responseMessage.content, '已禁用')
    assert.lengthOf(
      await AiChatMessage.query()
        .where('conversation_id', conversation.id)
        .where('role', 'assistant'),
      1
    )
    const disabledUser = await User.findOrFail(target.id)
    const confirmedRequest = await AiAgentConfirmation.findOrFail(confirmation.id)
    const assistantMessage = await AiChatMessage.findOrFail(confirmation.assistantMessageId)
    assert.isNotNull(disabledUser.disabledAt)
    assert.equal(confirmedRequest.status, 'confirmed')
    assert.lengthOf(assistantMessage.runtimeDetails, 1)
    assert.deepInclude(assistantMessage.runtimeDetails[0], {
      kind: 'tool',
      callId: `disable-user-${confirmation.id}`,
      phase: 'confirmed',
      state: 'done',
    })
    assert.notProperty(assistantMessage.runtimeDetails[0], 'message')
    assert.exists(
      await AuditLog.query()
        .where('action', 'agent.action_confirmed')
        .where('target_id', String(target.id))
        .first()
    )
    assert.exists(
      await AuditLog.query()
        .where('action', 'user.disabled')
        .where('target_id', String(target.id))
        .first()
    )
  })

  test('session approval follows generated operation risk and defaults to manual writes', async ({
    assert,
  }) => {
    const operations = await getOpenApiAgentOperations()
    assert.equal(
      operations.find((item) => item.method === 'POST' && item.path === '/api/v1/system/users')
        ?.aiRisk,
      'sensitive'
    )
    const allows = (method: string, aiRisk?: string) =>
      canAutoApprove({
        action: 'call_builtin_tool',
        targetType: 'openapi_operation',
        targetSummary: { method, aiRisk },
      })
    assert.isTrue(allows('GET'))
    assert.isFalse(allows('GET', 'sensitive'))
    for (const method of ['POST', 'PUT', 'PATCH']) {
      assert.isTrue(allows(method, 'standard'))
      assert.isFalse(allows(method))
      assert.isFalse(allows(method, 'unknown'))
      assert.isFalse(allows(method, 'sensitive'))
    }
    assert.isFalse(allows('DELETE', 'standard'))
  })

  test('session auto approval starts only after the first manual confirmation', async ({
    cleanup,
    client,
    assert,
  }) => {
    const superAdminRole = await Role.findByOrFail('code', 'super-admin')
    const user = await User.create({
      fullName: 'Session approval admin',
      email: `session-approval-${Date.now()}@example.com`,
      password: generateInitialPassword(),
    })
    await user.related('roles').sync([superAdminRole.id])
    const token = await User.accessTokens.create(user)
    const accessToken = token.value!.release()
    const conversation = await AiChatConversation.create({
      userId: user.id,
      title: 'Session approval',
    })
    const conversationPath = `/api/v1/ai-chat/conversations/${conversation.id}/approval-mode`

    const modeResponse = await client
      .patch(conversationPath)
      .bearerToken(accessToken)
      .json({ approvalMode: 'session_auto' })
    modeResponse.assertStatus(200)
    const modeData = (
      modeResponse.body() as {
        data: { approvalMode: string; sessionAutoApprovalGranted: boolean }
      }
    ).data
    assert.equal(modeData.approvalMode, 'session_auto')
    assert.isFalse(modeData.sessionAutoApprovalGranted)
    const approvalModeAudit = await AuditLog.query()
      .where('action', 'agent.chat_approval_mode_updated')
      .where('target_id', String(conversation.id))
      .firstOrFail()
    assert.deepEqual(approvalModeAudit.metadata, {
      previousApprovalMode: 'manual',
      approvalMode: 'session_auto',
      sessionAutoApprovalGranted: false,
    })

    const invalidConversationId = await client
      .patch('/api/v1/ai-chat/conversations/invalid/approval-mode')
      .bearerToken(accessToken)
      .json({ approvalMode: 'manual' })
    invalidConversationId.assertStatus(422)

    const otherUser = await User.create({
      fullName: 'Other session user',
      email: `other-session-${Date.now()}@example.com`,
      password: generateInitialPassword(),
    })
    const otherToken = await User.accessTokens.create(otherUser)
    const deniedModeResponse = await client
      .patch(conversationPath)
      .bearerToken(otherToken.value!.release())
      .json({ approvalMode: 'manual' })
    deniedModeResponse.assertStatus(404)

    cleanup(resetKnowledgeProviderForTests)
    getKnowledgeProvider().searchCatalog = async () => []
    const settings = await getAiAgentToolSettings()
    await updateAiAgentToolSettings(
      settings.map((item) =>
        item.code === 'search_knowledge_catalog'
          ? { ...item, enabled: true, mode: 'confirm' }
          : item
      )
    )
    async function queryPath() {
      const agentRunId = crypto.randomUUID()
      // Keep a sibling pending so the confirmation does not start a model turn.
      const { confirmation: sibling } = await createConfirmation(user, conversation)
      const proposal = await proposeAiAgentAction({
        action: 'call_builtin_tool',
        actionInput: { toolName: 'search_knowledge_catalog', arguments: { query: 'test' } },
        conversationId: conversation.id,
        userId: user.id,
        agentRunId,
      })
      await attachAgentRunConfirmations({
        conversationId: conversation.id,
        userId: user.id,
        agentRunId,
        assistantMessageId: sibling.assistantMessageId!,
      })
      return `/api/v1/ai-chat/conversations/${conversation.id}/confirmations/${proposal.id}/confirm`
    }
    const firstPath = await queryPath()
    const prematureAutoApproval = await client
      .post(firstPath)
      .bearerToken(accessToken)
      .json({ autoApprove: true })
    prematureAutoApproval.assertStatus(403)

    const firstManualApproval = await client.post(firstPath).bearerToken(accessToken)
    firstManualApproval.assertStatus(200)
    const grantedConversation = await AiChatConversation.findOrFail(conversation.id)
    assert.isNotNull(grantedConversation.sessionAutoApprovalGrantedAt)

    const second = await createConfirmation(user, conversation)
    const secondPath = `/api/v1/ai-chat/conversations/${conversation.id}/confirmations/${second.confirmation.id}/confirm`
    const subsequentAutoApproval = await client
      .post(secondPath)
      .bearerToken(accessToken)
      .json({ autoApprove: true })
    subsequentAutoApproval.assertStatus(403)
    const approvedQuery = await client
      .post(await queryPath())
      .bearerToken(accessToken)
      .json({ autoApprove: true })
    approvedQuery.assertStatus(200)
    const secondUser = await User.findOrFail(second.target.id)
    assert.isNull(secondUser.disabledAt)

    assert.isTrue(claimAiAgentConversation(conversation.id, user.id))
    try {
      const manualModeResponse = await client
        .patch(conversationPath)
        .bearerToken(accessToken)
        .json({ approvalMode: 'manual' })
      manualModeResponse.assertStatus(200)
      const manualModeData = (
        manualModeResponse.body() as {
          data: { sessionAutoApprovalGranted: boolean }
        }
      ).data
      assert.isFalse(manualModeData.sessionAutoApprovalGranted)
      assert.isFalse(claimAiAgentConversation(conversation.id, user.id))
    } finally {
      releaseAiAgentConversation(conversation.id, user.id)
    }
    const revoked = await client
      .post(await queryPath())
      .bearerToken(accessToken)
      .json({ autoApprove: true })
    revoked.assertStatus(403)
  })

  test('streams action progress and appends the result to the original assistant message', async ({
    client,
    assert,
  }) => {
    const superAdminRole = await Role.findByOrFail('code', 'super-admin')
    const user = await User.create({
      fullName: 'Streaming confirmation admin',
      email: `streaming-confirmation-${Date.now()}@example.com`,
      password: generateInitialPassword(),
    })
    await user.related('roles').sync([superAdminRole.id])
    const token = await User.accessTokens.create(user)
    const { target, confirmation, conversation } = await createConfirmation(user)
    const pendingMessage = await AiChatMessage.findOrFail(confirmation.assistantMessageId)
    pendingMessage.runtimeDetails.push({
      kind: 'plan',
      steps: [
        { key: 'identify_target', state: 'done' },
        { key: 'prepare_action', state: 'done' },
        { key: 'await_confirmation', state: 'running', startedAt: Date.now() - 10 },
      ],
    })
    await pendingMessage.save()

    const response = await client
      .post(
        `/api/v1/ai-chat/conversations/${conversation.id}/confirmations/${confirmation.id}/confirm/stream`
      )
      .bearerToken(token.value!.release())

    response.assertStatus(200)
    assert.include(response.header('content-type') ?? '', 'text/event-stream')
    const body = response.text()
    const doneEvent = body.split('event: done\n')[1]?.split('\n\n')[0]
    const statusEvents = body
      .split('\n\n')
      .filter((event) => event.startsWith('event: agent_status\n'))
      .map((event) => JSON.parse(event.split('\n')[1]!.replace(/^data: /, '')))
    assert.include(body, 'event: agent_status')
    assert.notInclude(body, 'event: assistant_segment_start')
    assert.include(body, 'event: delta')
    assert.include(body, 'event: done')
    assert.include(body, 'event: agent_plan')
    assert.include(body, '用户 ')
    assert.include(body, '已禁用')
    assert.include(body, '"state":"running"')
    assert.include(body, '"state":"done"')
    assert.isBelow(body.indexOf('"state":"running"'), body.indexOf('"state":"done"'))
    assert.lengthOf(statusEvents, 2)
    assert.equal(statusEvents[0].callId, `disable-user-${confirmation.id}`)
    assert.equal(statusEvents[1].callId, statusEvents[0].callId)
    const resultMessageId = JSON.parse(doneEvent!.replace(/^data: /, '')).message.id
    assert.equal(resultMessageId, confirmation.assistantMessageId)
    assert.lengthOf(
      await AiChatMessage.query()
        .where('conversation_id', conversation.id)
        .where('role', 'assistant'),
      1
    )
    const completedMessage = await AiChatMessage.findOrFail(confirmation.assistantMessageId)
    assert.include(completedMessage.content, '已禁用')
    const completedTool = completedMessage.runtimeDetails.find((item) => item.kind === 'tool')
    const completedPlan = completedMessage.runtimeDetails.find((item) => item.kind === 'plan')
    assert.isDefined(completedTool)
    assert.equal(completedTool?.phase, 'confirmed')
    assert.isDefined(completedPlan)
    if (completedPlan?.kind === 'plan') {
      assert.equal(completedPlan.steps[2]?.state, 'done')
      assert.isNumber(completedPlan.steps[2]?.durationMs)
    }
    assert.notInclude(
      completedMessage.runtimeDetails.map((item) => item.kind),
      'confirmation'
    )
    const disabledUser = await User.findOrFail(target.id)
    const confirmedProposal = await AiAgentConfirmation.findOrFail(confirmation.id)
    assert.isNotNull(disabledUser.disabledAt)
    assert.equal(confirmedProposal.status, 'confirmed')
  })

  test('creates a user after confirmation and discloses the initial password once', async ({
    client,
    assert,
  }) => {
    const superAdminRole = await Role.findByOrFail('code', 'super-admin')
    const memberRole = await Role.create({
      code: `agent-created-user-${Date.now()}`,
      name: 'Agent created user role',
    })
    const actor = await User.create({
      fullName: 'User creation administrator',
      email: `user-creation-admin-${Date.now()}@example.com`,
      password: generateInitialPassword(),
    })
    await actor.related('roles').sync([superAdminRole.id])
    const token = await User.accessTokens.create(actor)
    const conversation = await AiChatConversation.create({
      userId: actor.id,
      title: 'Create managed user',
    })
    const email = `created-by-agent-${Date.now()}@example.com`
    const agentRunId = crypto.randomUUID()
    const proposal = await proposeAiAgentAction({
      action: 'create_user',
      actionInput: { fullName: 'Created by Agent', email, roleIds: [memberRole.id] },
      conversationId: conversation.id,
      userId: actor.id,
      agentRunId,
    })
    const assistantMessage = await AiChatMessage.create({
      conversationId: conversation.id,
      role: 'assistant',
      content: '请确认创建用户。',
      runtimeDetails: [
        {
          kind: 'tool',
          name: 'system_management_change',
          state: 'done',
          callId: 'create-user-call',
          phase: 'awaiting_confirmation',
          detail: { action: 'create_user', confirmationId: proposal.id },
        },
      ],
    })
    const attached = await attachAgentRunConfirmations({
      conversationId: conversation.id,
      userId: actor.id,
      agentRunId,
      assistantMessageId: assistantMessage.id,
    })
    assert.lengthOf(attached, 1)

    const response = await client
      .post(
        `/api/v1/ai-chat/conversations/${conversation.id}/confirmations/${proposal.id}/confirm/stream`
      )
      .bearerToken(token.value!.release())

    response.assertStatus(200)
    const body = response.text()
    const credentialEvents = body
      .split('\n\n')
      .filter((event) => event.startsWith('event: credential_disclosure\n'))
    assert.lengthOf(credentialEvents, 1)
    const credentialPayload = JSON.parse(
      credentialEvents[0]!.split('\n')[1]!.replace(/^data: /, '')
    ) as { credential: { kind: string; value: string; label: string } }
    assert.equal(credentialPayload.credential.kind, 'password')
    assert.equal(credentialPayload.credential.label, email)

    const createdUser = await User.query().where('email', email).preload('roles').firstOrFail()
    assert.deepEqual(
      createdUser.roles.map((role) => role.id),
      [memberRole.id]
    )
    const completedMessage = await AiChatMessage.findOrFail(assistantMessage.id)
    assert.include(completedMessage.content, '初始密码已通过当前网页会话的一次性安全消息展示')
    assert.notInclude(completedMessage.content, credentialPayload.credential.value)
    const completedConfirmation = await AiAgentConfirmation.findOrFail(proposal.id)
    assert.notProperty(completedConfirmation.payload, 'password')
    assert.exists(
      await AuditLog.query()
        .where('action', 'user.created')
        .where('target_id', createdUser.id)
        .first()
    )
  })

  test('returns direct user credentials only through the secure disclosure callback', async ({
    assert,
  }) => {
    const superAdminRole = await Role.findByOrFail('code', 'super-admin')
    const memberRole = await Role.create({
      code: `agent-direct-user-${Date.now()}`,
      name: 'Agent direct user role',
    })
    const actor = await User.create({
      fullName: 'Direct user creation administrator',
      email: `direct-user-admin-${Date.now()}@example.com`,
      password: generateInitialPassword(),
    })
    await actor.related('roles').sync([superAdminRole.id])
    const email = `direct-created-by-agent-${Date.now()}@example.com`
    let disclosed: { kind: string; value: string; label: string } | undefined
    const ctx = {
      auth: { getUserOrFail: () => actor },
      request: {},
    } as unknown as import('@adonisjs/core/http').HttpContext

    const result = await executeAiAgentActionImmediately({
      action: 'create_user',
      actionInput: { fullName: 'Directly Created by Agent', email, roleIds: [memberRole.id] },
      ctx,
      onCredentialDisclosure: (credential) => {
        disclosed = credential
      },
    })

    const createdUser = await User.findBy('email', email)
    assert.deepEqual(result, {
      userId: createdUser?.id,
      credentialCreated: { kind: 'password', label: email },
    })
    assert.equal(disclosed?.kind, 'password')
    assert.equal(disclosed?.label, email)
    assert.isString(disclosed?.value)
    assert.notInclude(JSON.stringify(result), disclosed!.value)
  })

  test('ends the confirmation activity when a streamed proposal has expired', async ({
    client,
    assert,
  }) => {
    const superAdminRole = await Role.findByOrFail('code', 'super-admin')
    const user = await User.create({
      fullName: 'Expired streaming confirmation admin',
      email: `expired-stream-confirmation-${Date.now()}@example.com`,
      password: generateInitialPassword(),
    })
    await user.related('roles').sync([superAdminRole.id])
    const token = await User.accessTokens.create(user)
    const { confirmation, conversation } = await createConfirmation(user)
    confirmation.expiresAt = DateTime.now().minus({ minutes: 1 })
    await confirmation.save()

    const response = await client
      .post(
        `/api/v1/ai-chat/conversations/${conversation.id}/confirmations/${confirmation.id}/confirm/stream`
      )
      .bearerToken(token.value!.release())

    response.assertStatus(200)
    const body = response.text()
    assert.include(body, '"state":"running"')
    assert.include(body, '"state":"error"')
    assert.include(body, 'event: error')
    const expiredMessage = await AiChatMessage.findOrFail(confirmation.assistantMessageId)
    assert.deepInclude(expiredMessage.runtimeDetails[0], {
      kind: 'tool',
      state: 'error',
      phase: 'expired',
      message: '确认请求已过期，请重新发起',
    })
  })

  test('rechecks user update permission when a user confirms', async ({ client, assert }) => {
    const readPermission = await Permission.findByOrFail('code', 'api-keys:read')
    const role = await Role.create({ code: `reader-${Date.now()}`, name: 'Reader' })
    await role.related('permissions').sync([readPermission.id])
    const user = await User.create({
      fullName: 'Confirmation reader',
      email: `confirmation-reader-${Date.now()}@example.com`,
      password: generateInitialPassword(),
    })
    await user.related('roles').sync([role.id])
    const token = await User.accessTokens.create(user)
    const { target, confirmation, conversation } = await createConfirmation(user)

    const response = await client
      .post(
        `/api/v1/ai-chat/conversations/${conversation.id}/confirmations/${confirmation.id}/confirm`
      )
      .bearerToken(token.value!.release())

    response.assertStatus(403)
    const disabledUser = await User.findOrFail(target.id)
    const confirmedRequest = await AiAgentConfirmation.findOrFail(confirmation.id)
    assert.isNull(disabledUser.disabledAt)
    assert.equal(confirmedRequest.status, 'pending')
    assert.isNull(confirmedRequest.executionToken)
  })

  test('claims a confirmation before execution so concurrent approvals run only once', async ({
    client,
    assert,
  }) => {
    const superAdminRole = await Role.findByOrFail('code', 'super-admin')
    const user = await User.create({
      fullName: 'Concurrent confirmation admin',
      email: `concurrent-confirmation-${Date.now()}@example.com`,
      password: generateInitialPassword(),
    })
    await user.related('roles').sync([superAdminRole.id])
    const token = await User.accessTokens.create(user)
    const { target, confirmation, conversation } = await createConfirmation(user)
    const endpoint = `/api/v1/ai-chat/conversations/${conversation.id}/confirmations/${confirmation.id}/confirm`

    const [first, second] = await Promise.all([
      client.post(endpoint).bearerToken(token.value!.release()),
      client.post(endpoint).bearerToken(token.value!.release()),
    ])

    assert.sameMembers([first.status(), second.status()], [200, 409])
    const disabledUser = await User.findOrFail(target.id)
    assert.isNotNull(disabledUser.disabledAt)
    const auditEvents = await AuditLog.query()
      .where('action', 'user.disabled')
      .where('target_id', target.id)
    assert.equal(auditEvents.length, 1)
  })

  test('serializes concurrent admin disable operations and keeps an enabled super-admin', async ({
    client,
    assert,
  }) => {
    const superAdminRole = await Role.findByOrFail('code', 'super-admin')
    const firstAdmin = await User.create({
      fullName: 'First active admin',
      email: `first-active-admin-${Date.now()}@example.com`,
      password: generateInitialPassword(),
    })
    const secondAdmin = await User.create({
      fullName: 'Second active admin',
      email: `second-active-admin-${Date.now()}@example.com`,
      password: generateInitialPassword(),
    })
    await firstAdmin.related('roles').sync([superAdminRole.id])
    await secondAdmin.related('roles').sync([superAdminRole.id])
    const firstToken = await User.accessTokens.create(firstAdmin)
    const secondToken = await User.accessTokens.create(secondAdmin)
    const firstProposal = await createDisableUserConfirmation(firstAdmin, secondAdmin)
    const secondProposal = await createDisableUserConfirmation(secondAdmin, firstAdmin)
    const endpoint = (proposal: Awaited<ReturnType<typeof createDisableUserConfirmation>>) =>
      `/api/v1/ai-chat/conversations/${proposal.conversation.id}/confirmations/${proposal.confirmation.id}/confirm`

    const responses = await Promise.all([
      client.post(endpoint(firstProposal)).bearerToken(firstToken.value!.release()),
      client.post(endpoint(secondProposal)).bearerToken(secondToken.value!.release()),
    ])

    assert.isTrue(responses.some((response) => response.status() === 200))
    const enabledAdmins = await User.query()
      .whereNull('disabled_at')
      .whereHas('roles', (roles) => roles.where('roles.id', superAdminRole.id))
    assert.isAtLeast(enabledAdmins.length, 1)
  })

  test('returns a safe summary without exposing payload or fabricating a target ID', async ({
    client,
    assert,
  }) => {
    const superAdminRole = await Role.findByOrFail('code', 'super-admin')
    const user = await User.create({
      fullName: 'Summary admin',
      email: `summary-admin-${Date.now()}@example.com`,
      password: generateInitialPassword(),
    })
    await user.related('roles').sync([superAdminRole.id])
    const token = await User.accessTokens.create(user)
    const { confirmation, conversation } = await createConfirmation(user)
    confirmation.targetId = null
    confirmation.targetSummary = null
    await confirmation.save()

    const response = await client
      .get(`/api/v1/ai-chat/conversations/${conversation.id}`)
      .bearerToken(token.value!.release())

    response.assertStatus(200)
    const confirmationSummary = response.body().data.confirmations[0]
    assert.equal(confirmationSummary.impact, 'destructive')
    assert.deepEqual(confirmationSummary.changeSummary, [
      { field: 'account_status', value: 'disabled' },
    ])
    assert.notProperty(confirmationSummary, 'payload')
    assert.equal(confirmationSummary.id, confirmation.id)
    assert.isNull(confirmationSummary.targetId)
    assert.isNull(confirmationSummary.presentation.targetLabel)
  })

  test('streams cancellation status and the updated assistant message', async ({
    client,
    assert,
  }) => {
    const user = await User.create({
      fullName: 'Streaming cancellation user',
      email: `streaming-cancellation-${Date.now()}@example.com`,
      password: generateInitialPassword(),
    })
    const token = await User.accessTokens.create(user)
    const conversation = await AiChatConversation.create({
      userId: user.id,
      title: 'Cancel MCP tool',
    })
    const message = await AiChatMessage.create({
      conversationId: conversation.id,
      role: 'assistant',
      content: '',
    })
    const confirmation = await AiAgentConfirmation.create({
      conversationId: conversation.id,
      assistantMessageId: message.id,
      requestedByUserId: user.id,
      agentRunId: crypto.randomUUID(),
      action: 'call_mcp_tool',
      targetType: 'mcp_tool',
      targetId: 'get_memory_info_tool',
      targetSummary: { name: 'system-info', toolName: 'get_memory_info_tool' },
      payload: {},
      status: 'pending',
      expiresAt: DateTime.now().plus({ minutes: 5 }),
    })
    message.runtimeDetails = [
      {
        kind: 'tool',
        name: 'get_memory_info_tool',
        state: 'done',
        callId: 'memory-info-call',
        phase: 'awaiting_confirmation',
        detail: {
          action: 'call_mcp_tool',
          confirmationId: confirmation.id,
          toolName: 'get_memory_info_tool',
        },
      },
    ]
    await message.save()

    const response = await client
      .post(
        `/api/v1/ai-chat/conversations/${conversation.id}/confirmations/${confirmation.id}/cancel/stream`
      )
      .bearerToken(token.value!.release())

    response.assertStatus(200)
    assert.include(response.header('content-type') ?? '', 'text/event-stream')
    const body = response.text()
    assert.include(body, 'event: delta')
    assert.include(body, '操作已取消，未执行。')
    assert.include(body, 'event: done')
    const doneEvent = body.split('event: done\n')[1]?.split('\n\n')[0]
    const done = JSON.parse(doneEvent!.replace(/^data: /, ''))
    assert.equal(done.message.id, message.id)
    assert.equal(done.message.content, '操作已取消，未执行。')
    assert.lengthOf(done.confirmations, 0)
  })

  test('audits when a user tries to confirm an already-expired proposal', async ({
    client,
    assert,
  }) => {
    const superAdminRole = await Role.findByOrFail('code', 'super-admin')
    const user = await User.create({
      fullName: 'Expired confirmation admin',
      email: `expired-confirmation-${Date.now()}@example.com`,
      password: generateInitialPassword(),
    })
    await user.related('roles').sync([superAdminRole.id])
    const token = await User.accessTokens.create(user)
    const { target, confirmation, conversation } = await createConfirmation(user)
    await AiAgentConfirmation.query()
      .where('id', confirmation.id)
      .update({
        expiresAt: DateTime.now().minus({ minutes: 1 }),
      })

    const response = await client
      .post(
        `/api/v1/ai-chat/conversations/${conversation.id}/confirmations/${confirmation.id}/confirm`
      )
      .bearerToken(token.value!.release())

    response.assertStatus(422)
    const expiredConfirmation = await AiAgentConfirmation.findOrFail(confirmation.id)
    assert.equal(expiredConfirmation.status, 'expired')
    assert.exists(
      await AuditLog.query()
        .where('action', 'agent.proposal_expired')
        .where('target_id', String(target.id))
        .first()
    )
  })

  test('audits orphaned confirmations when an agent run ends without attaching them', async ({
    assert,
  }) => {
    const superAdminRole = await Role.findByOrFail('code', 'super-admin')
    const user = await User.create({
      fullName: 'Orphan confirmations admin',
      email: `orphan-confirmation-${Date.now()}@example.com`,
      password: generateInitialPassword(),
    })
    await user.related('roles').sync([superAdminRole.id])
    const conversation = await AiChatConversation.create({
      userId: user.id,
      title: 'Orphan run',
    })
    const target = await User.create({
      fullName: 'Target',
      email: crypto.randomUUID() + '@example.com',
      password: generateInitialPassword(),
    })
    const agentRunId = crypto.randomUUID()
    await AiAgentConfirmation.create({
      conversationId: conversation.id,
      requestedByUserId: user.id,
      agentRunId,
      action: 'disable_user',
      targetType: 'user',
      targetId: String(target.id),
      targetSummary: { name: target.fullName },
      payload: { userId: target.id },
      status: 'pending',
      expiresAt: DateTime.now().plus({ minutes: 5 }),
    })

    const fakeContext = {
      request: { id: () => 'test-request-id', ip: () => '127.0.0.1', header: () => null },
    } as unknown as import('@adonisjs/core/http').HttpContext
    const { failUnattachedAgentRunConfirmations } = await import('#ai/core/ai_agent_confirmation')
    await failUnattachedAgentRunConfirmations({
      conversationId: conversation.id,
      userId: user.id,
      agentRunId,
      ctx: fakeContext,
    })

    const failedConfirmation = await AiAgentConfirmation.query()
      .where('conversation_id', conversation.id)
      .firstOrFail()
    assert.equal(failedConfirmation.status, 'failed')
    assert.exists(
      await AuditLog.query()
        .where('action', 'agent.proposal_failed')
        .where('target_id', String(target.id))
        .first()
    )
  })

  test('enforces underlying tool permissions for call_builtin_tool without requiring agent-config:read', async ({
    cleanup,
    client,
    assert,
  }) => {
    cleanup(resetKnowledgeProviderForTests)
    getKnowledgeProvider().searchCatalog = async () => []
    const settings = await getAiAgentToolSettings()
    await updateAiAgentToolSettings(
      settings.map((item) =>
        item.code === 'search_knowledge_catalog'
          ? { ...item, enabled: true, mode: 'confirm' }
          : item
      )
    )

    const knowledgeReadPermission = await Permission.findByOrFail('code', 'knowledge:read')
    const knowledgeRole = await Role.create({
      code: `knowledge-only-confirm-${Date.now()}`,
      name: 'Knowledge Reader',
    })
    await knowledgeRole.related('permissions').sync([knowledgeReadPermission.id])
    const reader = await User.create({
      fullName: 'Knowledge Reader User',
      email: `knowledge-reader-${Date.now()}@example.com`,
      password: generateInitialPassword(),
    })
    await reader.related('roles').sync([knowledgeRole.id])
    const readerToken = await User.accessTokens.create(reader)
    const conversation = await AiChatConversation.create({
      userId: reader.id,
      title: 'Knowledge confirm permission',
    })
    const agentRunId = crypto.randomUUID()
    const { confirmation: sibling } = await createConfirmation(reader, conversation)
    const proposal = await proposeAiAgentAction({
      action: 'call_builtin_tool',
      actionInput: { toolName: 'search_knowledge_catalog', arguments: { query: 'guide' } },
      conversationId: conversation.id,
      userId: reader.id,
      agentRunId,
    })
    await attachAgentRunConfirmations({
      conversationId: conversation.id,
      userId: reader.id,
      agentRunId,
      assistantMessageId: sibling.assistantMessageId!,
    })
    const allowed = await client
      .post(`/api/v1/ai-chat/conversations/${conversation.id}/confirmations/${proposal.id}/confirm`)
      .bearerToken(readerToken.value!.release())
    allowed.assertStatus(200)

    const noPermUser = await User.create({
      fullName: 'No Knowledge User',
      email: `no-knowledge-${Date.now()}@example.com`,
      password: generateInitialPassword(),
    })
    await assert.rejects(
      () =>
        proposeAiAgentAction({
          action: 'call_builtin_tool',
          actionInput: { toolName: 'search_knowledge_catalog', arguments: { query: 'guide' } },
          conversationId: conversation.id,
          userId: noPermUser.id,
          agentRunId: crypto.randomUUID(),
        }),
      /权限/
    )
  })

  test('shares catalog document IDs and preserves capabilityMode and hasPdfAttachments on confirmation', async ({
    cleanup,
    client,
    assert,
  }) => {
    cleanup(resetKnowledgeProviderForTests)
    const observedPublicOnly: boolean[] = []
    getKnowledgeProvider().searchCatalog = async (input) => {
      observedPublicOnly.push(input.access.roleIds.length === 0 && !input.access.isSuperAdmin)
      return [
        { documentId: 77, title: 'Public Guide', summary: 'Summary', topics: [], similarity: 0.9 },
      ]
    }
    getKnowledgeProvider().search = async (input) => {
      observedPublicOnly.push(input.access.roleIds.length === 0 && !input.access.isSuperAdmin)
      return [
        {
          documentId: 77,
          title: 'Public Guide',
          chunkId: 101,
          content: 'Public chunk',
          similarity: 0.9,
        },
      ]
    }
    const settings = await getAiAgentToolSettings()
    await updateAiAgentToolSettings(
      settings.map((item) =>
        item.code === 'search_knowledge' || item.code === 'read_pdf_attachment'
          ? { ...item, enabled: true, mode: 'confirm' }
          : item.code === 'search_knowledge_catalog'
            ? { ...item, enabled: true, mode: 'direct' }
            : item
      )
    )

    const superAdminRole = await Role.findByOrFail('code', 'super-admin')
    const user = await User.create({
      fullName: 'Catalog Confirm Admin',
      email: `catalog-confirm-${Date.now()}@example.com`,
      password: generateInitialPassword(),
    })
    await user.related('roles').sync([superAdminRole.id])
    const token = await User.accessTokens.create(user)
    const conversation = await AiChatConversation.create({
      userId: user.id,
      title: 'Shared catalog confirmation',
    })
    const agentRunId = crypto.randomUUID()
    const tools = await createConfiguredAiAgentTools({
      userId: user.id,
      conversationId: conversation.id,
      agentRunId,
      capabilityMode: 'knowledge-only',
    })
    const catalogTool = tools.find((tool) => tool.name === 'search_knowledge_catalog')!
    const detailTool = tools.find(
      (tool) => tool.name === 'search_knowledge'
    ) as typeof catalogTool & {
      prepareConfirmation: (args: unknown) => Promise<{ id: number }>
    }
    await catalogTool.execute('call-catalog', { query: 'public guide' })
    const detailProposal = (await detailTool.prepareConfirmation({
      query: 'public guide',
      documentIds: [77],
    })) as { id: number }
    const { confirmation: sibling } = await createConfirmation(user, conversation)
    await attachAgentRunConfirmations({
      conversationId: conversation.id,
      userId: user.id,
      agentRunId,
      assistantMessageId: sibling.assistantMessageId!,
    })
    const confirmResponse = await client
      .post(
        `/api/v1/ai-chat/conversations/${conversation.id}/confirmations/${detailProposal.id}/confirm`
      )
      .bearerToken(token.value!.release())
    confirmResponse.assertStatus(200)
    assert.deepEqual(observedPublicOnly, [true, true])

    const pdfAgentRunId = crypto.randomUUID()
    const pdfProposal = await proposeAiAgentAction({
      action: 'call_builtin_tool',
      actionInput: {
        toolName: 'read_pdf_attachment',
        arguments: { messageId: sibling.assistantMessageId! },
        hasPdfAttachments: true,
        capabilityMode: 'full',
      },
      conversationId: conversation.id,
      userId: user.id,
      agentRunId: pdfAgentRunId,
    })
    await attachAgentRunConfirmations({
      conversationId: conversation.id,
      userId: user.id,
      agentRunId: pdfAgentRunId,
      assistantMessageId: sibling.assistantMessageId!,
    })
    const pdfRecord = await AiAgentConfirmation.findOrFail(pdfProposal.id)
    assert.equal(pdfRecord.status, 'pending')
  })

  test('rejects confirming a proposal that already holds an execution_token lock', async ({
    client,
    assert,
  }) => {
    const superAdminRole = await Role.findByOrFail('code', 'super-admin')
    const user = await User.create({
      fullName: 'Locked proposal admin',
      email: `locked-proposal-${Date.now()}@example.com`,
      password: generateInitialPassword(),
    })
    await user.related('roles').sync([superAdminRole.id])
    const token = await User.accessTokens.create(user)
    const { target, confirmation, conversation } = await createConfirmation(user)
    await AiAgentConfirmation.query()
      .where('id', confirmation.id)
      .update({
        executionToken: crypto.randomUUID(),
        executionStartedAt: DateTime.now().minus({ minutes: 6 }),
      })

    const response = await client
      .post(
        `/api/v1/ai-chat/conversations/${conversation.id}/confirmations/${confirmation.id}/confirm`
      )
      .bearerToken(token.value!.release())

    response.assertStatus(409)
    const untouchedUser = await User.findOrFail(target.id)
    assert.isNull(untouchedUser.disabledAt)
  })

  test('fences terminal confirmation updates on execution_token', async ({
    cleanup,
    client,
    assert,
  }) => {
    cleanup(resetKnowledgeProviderForTests)
    const settings = await getAiAgentToolSettings()
    await updateAiAgentToolSettings(
      settings.map((item) =>
        item.code === 'search_knowledge_catalog'
          ? { ...item, enabled: true, mode: 'confirm' }
          : item
      )
    )
    const knowledgeReadPermission = await Permission.findByOrFail('code', 'knowledge:read')
    const role = await Role.create({
      code: `fencing-confirm-${Date.now()}`,
      name: 'Fencing Reader',
    })
    await role.related('permissions').sync([knowledgeReadPermission.id])
    const user = await User.create({
      fullName: 'Fencing User',
      email: `fencing-user-${Date.now()}@example.com`,
      password: generateInitialPassword(),
    })
    await user.related('roles').sync([role.id])
    const token = await User.accessTokens.create(user)
    const conversation = await AiChatConversation.create({
      userId: user.id,
      title: 'Execution token fencing',
    })
    const { confirmation: sibling } = await createConfirmation(user, conversation)
    const agentRunId = crypto.randomUUID()
    const proposal = await proposeAiAgentAction({
      action: 'call_builtin_tool',
      actionInput: { toolName: 'search_knowledge_catalog', arguments: { query: 'fence' } },
      conversationId: conversation.id,
      userId: user.id,
      agentRunId,
    })
    await attachAgentRunConfirmations({
      conversationId: conversation.id,
      userId: user.id,
      agentRunId,
      assistantMessageId: sibling.assistantMessageId!,
    })
    const stolenToken = crypto.randomUUID()
    getKnowledgeProvider().searchCatalog = async () => {
      await AiAgentConfirmation.query()
        .where('id', proposal.id)
        .update({ executionToken: stolenToken })
      return []
    }

    const response = await client
      .post(`/api/v1/ai-chat/conversations/${conversation.id}/confirmations/${proposal.id}/confirm`)
      .bearerToken(token.value!.release())

    response.assertStatus(409)
    const record = await AiAgentConfirmation.findOrFail(proposal.id)
    assert.equal(record.status, 'pending')
    assert.equal(record.executionToken, stolenToken)
  })

  test('excludes legacy llm-config aliases and handles omitted optional OpenAPI request bodies', async ({
    assert,
  }) => {
    const operations = await getOpenApiAgentOperations()
    assert.isUndefined(operations.find((op) => op.path === '/api/v1/system/llm-config'))
    assert.isUndefined(operations.find((op) => op.path === '/api/v1/system/llm-config/test'))

    const validated = validateOpenApiAgentInput(
      {
        name: 'openapi_post_optional_body',
        method: 'POST',
        path: '/api/v1/example',
        aiRisk: 'standard',
        operationId: 'optionalBody',
        summary: 'Optional body',
        description: '',
        parameters: [],
        requestBody: {
          required: false,
          schema: {
            type: 'object',
            properties: { note: { type: 'string' } },
            required: ['note'],
          },
        },
      },
      {}
    )
    assert.deepEqual(validated, { path: {}, query: {} })
  })
})
