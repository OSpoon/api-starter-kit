import { fileURLToPath } from 'node:url'

import testUtils from '@adonisjs/core/services/test_utils'
import db from '@adonisjs/lucid/services/db'
import openapi from '@foadonis/openapi/services/main'
import { test } from '@japa/runner'

import { createAiEvaluationTools, getEvaluationToolDefinitions } from '#ai/evaluation/ai_evaluation'
import {
  createOpenApiAgentTools,
  executeOpenApiAgentOperation,
  getOpenApiAgentOperations,
  isOpenApiAgentToolInConfirmMode,
} from '#ai/registry/ai_agent_openapi_tool_registry'
import { createConfiguredAiAgentTools } from '#ai/registry/ai_agent_tool_registry'
import AiAgentConfiguration from '#models/ai_agent_configuration'
import LlmConfiguration from '#models/llm_configuration'
import Permission from '#models/permission'
import Role from '#models/role'
import User from '#models/user'
import { generateInitialPassword } from '#security/user_credentials'
import {
  decryptAiAgentMcpSecrets,
  replaceAiAgentMcpConfiguration,
} from '#services/ai_agent_mcp_configuration_service'
import { loadAiAgentSkill, removeAiAgentSkill } from '#services/ai_agent_skill_service'
import {
  readRuntimeLlmConfiguration,
  readTtsConfiguration,
} from '#services/llm_configuration_service'
import { getMineruToken, updateMineruToken } from '#services/mineru_configuration_service'

async function createActor(permissionCodes: string[]) {
  const permissions = await Promise.all(
    permissionCodes.map((code) => Permission.findByOrFail('code', code))
  )
  const role = await Role.create({
    code: `agent-config-${crypto.randomUUID()}`,
    name: 'Agent config role',
  })
  await role.related('permissions').sync(permissions.map(({ id }) => id))
  const user = await User.create({
    fullName: 'Agent config operator',
    email: `agent-config-${crypto.randomUUID()}@example.com`,
    password: generateInitialPassword(),
  })
  await user.related('roles').sync([role.id])
  const token = await User.accessTokens.create(user)
  return token.value!.release()
}

async function createSuperAdminToken() {
  const role =
    (await Role.findBy('code', 'super-admin')) ??
    (await Role.create({ code: 'super-admin', name: 'Super Admin' }))
  const user = await User.create({
    fullName: 'Agent config super admin',
    email: `agent-config-sa-${crypto.randomUUID()}@example.com`,
    password: generateInitialPassword(),
  })
  await user.related('roles').sync([role.id])
  const token = await User.accessTokens.create(user)
  return token.value!.release()
}

test.group('Agent configuration', (group) => {
  group.each.setup(() => testUtils.db().wrapInGlobalTransaction())

  test('requires Agent configuration permissions', async ({ client }) => {
    const token = await createActor(['agent-config:read'])
    const allowed = await client.get('/api/v1/system/agent-config').bearerToken(token)
    allowed.assertStatus(200)

    const denied = await client
      .put('/api/v1/system/agent-config')
      .bearerToken(token)
      .json({ tools: [] })
    denied.assertStatus(403)

    const deniedTts = await client
      .put('/api/v1/system/agent-config/llm/tts')
      .bearerToken(token)
      .field('ttsModel', 'Breeze-TTS-2-mlx-4bit')
    deniedTts.assertStatus(403)
  })

  test('does not expose per-tool MCP execution mode overrides', async ({ client }) => {
    const token = await createActor(['agent-config:update'])
    const [server] = await replaceAiAgentMcpConfiguration({
      'system-info': { type: 'stdio', command: 'node', args: [], enabled: true },
    })

    const response = await client
      .put(`/api/v1/system/agent-config/mcp-servers/${server!.id}/tool-execution-mode`)
      .bearerToken(token)
      .json({ toolName: 'read_status', mode: 'direct' })
    response.assertStatus(404)
  })

  test('edits an MCP service by identity when renaming and switching transport', async ({
    client,
    assert,
  }) => {
    const token = await createSuperAdminToken()
    const [server] = await replaceAiAgentMcpConfiguration({
      'old-name': {
        type: 'stdio',
        command: 'node',
        args: [],
        environment: { SERVICE_TOKEN: 'secret-value' },
        enabled: true,
      },
    })
    assert.isDefined(server)

    const current = await client
      .get('/api/v1/system/agent-config/mcp-servers/configuration')
      .bearerToken(token)
    current.assertStatus(200)
    const currentData = current.body().data as {
      mcpServers: Record<string, { id: string; environmentKeys: string[]; environment?: unknown }>
    }
    const currentConfiguration = currentData.mcpServers['old-name']
    assert.equal(currentConfiguration.id, server!.id)
    assert.deepEqual(currentConfiguration.environmentKeys, ['SERVICE_TOKEN'])
    assert.notProperty(currentConfiguration, 'environment')

    const addedVariable = await client
      .put('/api/v1/system/agent-config/mcp-servers/configuration')
      .bearerToken(token)
      .json({
        mcpServers: {
          'old-name': {
            id: server!.id,
            type: 'stdio',
            command: 'node',
            args: [],
            env: { EXTRA_VALUE: 'second-secret' },
            enabled: true,
          },
        },
      })
    addedVariable.assertStatus(200)
    const addedVariableData = addedVariable.body().data as {
      items: Array<{ id: string }>
    }
    const stdioServer = addedVariableData.items[0]!
    assert.notEqual(stdioServer.id, server!.id)
    const updatedEnvironment = await AiAgentConfiguration.findOrFail(1)
    assert.deepEqual(
      decryptAiAgentMcpSecrets(updatedEnvironment.mcpServers['old-name']?.environment),
      { SERVICE_TOKEN: 'secret-value', EXTRA_VALUE: 'second-secret' }
    )

    const updated = await client
      .put('/api/v1/system/agent-config/mcp-servers/configuration')
      .bearerToken(token)
      .json({
        mcpServers: {
          renamed: {
            id: stdioServer.id,
            type: 'http',
            url: 'https://example.com/mcp',
            enabled: true,
          },
        },
      })
    updated.assertStatus(200)
    const updatedData = updated.body().data as { items: Array<{ id: string; name: string }> }
    const updatedServer = updatedData.items[0]!
    assert.equal(updatedData.items.length, 1)
    assert.equal(updatedServer.name, 'renamed')
    assert.notEqual(updatedServer.id, stdioServer.id)

    const stored = await AiAgentConfiguration.findOrFail(1)
    assert.deepEqual(decryptAiAgentMcpSecrets(stored.mcpServers.renamed?.environment), {
      SERVICE_TOKEN: 'secret-value',
      EXTRA_VALUE: 'second-secret',
    })

    const renamed = await client
      .put('/api/v1/system/agent-config/mcp-servers/configuration')
      .bearerToken(token)
      .json({
        mcpServers: {
          'final-name': {
            id: updatedServer.id,
            type: 'http',
            url: 'https://example.com/mcp',
            enabled: true,
          },
        },
      })
    renamed.assertStatus(200)
    const renamedData = renamed.body().data as { items: Array<{ id: string; name: string }> }
    assert.equal(renamedData.items[0]?.name, 'final-name')
    assert.equal(renamedData.items[0]?.id, updatedServer.id)

    const removedVariable = await client
      .put('/api/v1/system/agent-config/mcp-servers/configuration')
      .bearerToken(token)
      .json({
        mcpServers: {
          'final-name': {
            id: updatedServer.id,
            type: 'http',
            url: 'https://example.com/mcp',
            removeEnvironmentKeys: ['SERVICE_TOKEN'],
            enabled: true,
          },
        },
      })
    removedVariable.assertStatus(200)
    const finalConfiguration = await AiAgentConfiguration.findOrFail(1)
    assert.deepEqual(
      decryptAiAgentMcpSecrets(finalConfiguration.mcpServers['final-name']?.environment),
      { EXTRA_VALUE: 'second-secret' }
    )

    const staleId = await client
      .put('/api/v1/system/agent-config/mcp-servers/configuration')
      .bearerToken(token)
      .json({
        mcpServers: {
          stale: {
            id: crypto.randomUUID(),
            type: 'http',
            url: 'https://example.com/mcp',
          },
        },
      })
    staleId.assertStatus(404)
  })

  test('documents MCP service identity and saved secret names in OpenAPI', async ({ assert }) => {
    const document = await openapi.buildDocument()
    const path = document.paths['/api/v1/system/agent-config/mcp-servers/configuration']
    const request = JSON.stringify(path?.put?.requestBody)
    const response = JSON.stringify(path?.get?.responses['200'])

    assert.isDefined(path?.get)
    assert.isDefined(path?.put)
    assert.include(request, 'id')
    assert.include(request, 'removeEnvironmentKeys')
    assert.include(request, 'removeHeaderNames')
    assert.include(response, 'environmentKeys')
    assert.include(response, 'headerNames')
    assert.property(path?.put?.responses ?? {}, '404')
  })

  test('uses method defaults and allows every OpenAPI method mode to be configured', async ({
    client,
    assert,
  }) => {
    const existing = await AiAgentConfiguration.find(1)
    if (existing) {
      existing.toolModes = {}
      await existing.save()
    }
    const token = await createActor(['agent-config:read', 'agent-config:update'])
    const endpoint = '/api/v1/system/agent-config'
    const current = await client.get(endpoint).bearerToken(token)
    current.assertStatus(200)
    const data = current.body().data as {
      tools: Array<{ code: string; enabled: boolean; mode: 'direct' | 'confirm' }>
      openapi: {
        enabled: boolean
        methodModes: Record<string, string>
      }
    }
    assert.equal(data.openapi.methodModes.GET, 'direct')
    assert.equal(data.openapi.methodModes.POST, 'confirm')
    assert.equal(data.openapi.methodModes.DELETE, 'disabled')

    const methodModes = {
      GET: 'confirm',
      POST: 'direct',
      PUT: 'confirm',
      PATCH: 'confirm',
      DELETE: 'direct',
    }
    const saved = await client
      .put(endpoint)
      .bearerToken(token)
      .json({
        tools: data.tools.map(({ code, enabled, mode }) => ({ code, enabled, mode })),
        openapi: { enabled: true, methodModes },
      })
    saved.assertStatus(200)
    assert.deepEqual(saved.body().data.openapi.methodModes, methodModes)

    const deleteConfirm = await client
      .put(endpoint)
      .bearerToken(token)
      .json({
        tools: data.tools.map(({ code, enabled, mode }) => ({ code, enabled, mode })),
        openapi: { enabled: true, methodModes: { ...methodModes, DELETE: 'confirm' } },
      })
    deleteConfirm.assertStatus(200)
    assert.equal(deleteConfirm.body().data.openapi.methodModes.DELETE, 'confirm')
  })

  test('documents OpenAPI method settings in the generated contract', async ({ assert }) => {
    const document = await openapi.buildDocument()
    const path = document.paths['/api/v1/system/agent-config']
    const response = JSON.stringify(path?.get?.responses['200'])
    const request = JSON.stringify(path?.put?.requestBody)

    assert.isDefined(path?.get)
    assert.isDefined(path?.put)
    assert.deepEqual(path?.get?.security, [{ bearerAuth: [] }])
    assert.include(response, 'openapi')
    assert.include(response, 'methodModes')
    assert.include(response, 'DELETE')
    assert.include(request, 'methodModes')
    assert.include(request, 'PATCH')
    assert.include(request, 'disabled')
  })

  test('uses production read schemas with isolated evaluation executors', async ({ assert }) => {
    const definitions = await getEvaluationToolDefinitions()
    const tools = createAiEvaluationTools(definitions, () => ({
      search_knowledge: { sources: [] },
    }))
    const search = tools.find((tool) => tool.name === 'search_knowledge')!
    assert.includeMembers([...(search.parameters.required ?? [])], ['query', 'documentIds'])
    const users = tools.find((tool) => tool.name === 'openapi_get_get_api_v1_system_users')!
    assert.property(users.parameters.properties!, 'limit')
    assert.isTrue(tools.every((tool) => !tool.prepareConfirmation))
    assert.isTrue(
      tools.every(
        (tool) => !tool.name.startsWith('openapi_') || tool.name.startsWith('openapi_get_')
      )
    )
    const result = await search.execute('mock', { query: 'demo', documentIds: [1] })
    assert.deepEqual(result.details, { sources: [] })
  })

  test('exposes API Key operations through the generated OpenAPI registry', async ({ assert }) => {
    const operations = await getOpenApiAgentOperations()
    const apiKeyOperations = operations.filter((operation) =>
      operation.path.startsWith('/api/v1/api-keys')
    )

    assert.deepEqual(apiKeyOperations.map(({ method }) => method).sort(), [
      'DELETE',
      'GET',
      'POST',
      'PUT',
    ])
  })

  test('flattens OpenAPI query arguments and accepts the previous nested shape', async ({
    assert,
  }) => {
    await AiAgentConfiguration.updateOrCreate(
      { id: 1 },
      { enabledTools: ['openapi_operations'], toolModes: {} }
    )
    const user = await User.create({
      fullName: 'OpenAPI tool tester',
      email: `openapi-tool-${crypto.randomUUID()}@example.com`,
      password: generateInitialPassword(),
    })

    const tools = await createOpenApiAgentTools({
      userId: user.id,
      conversationId: 1,
      agentRunId: crypto.randomUUID(),
      auditContext: {
        request: {
          header: (name: string) => (name.toLowerCase() === 'authorization' ? 'Bearer test' : null),
        },
      } as unknown as import('@adonisjs/core/http').HttpContext,
    })
    const usersTool = tools.find((tool) => tool.name === 'openapi_get_get_api_v1_system_users')
    if (!usersTool) throw new Error('Expected the managed users OpenAPI tool')
    assert.equal(usersTool.exposure, 'deferred')
    const properties = usersTool.parameters.properties ?? {}
    assert.equal((properties.limit as { type?: string }).type, 'integer')
    assert.notProperty(properties, 'query')

    const originalFetch = globalThis.fetch
    const requestUrls: URL[] = []
    globalThis.fetch = async (input) => {
      requestUrls.push(new URL(String(input)))
      return new Response(JSON.stringify({ data: { items: [], meta: {} } }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    }
    try {
      for (const [index, args] of [{ limit: 20 }, { query: { limit: '20' } }].entries()) {
        const result = await usersTool.execute(String(index), args)
        assert.equal((result.details as { kind?: string }).kind, 'api_result')
      }
      assert.deepEqual(
        requestUrls.map((url) => url.searchParams.get('limit')),
        ['20', '20']
      )
    } finally {
      globalThis.fetch = originalFetch
    }
  })

  test('exposes user and role APIs and keeps their mutations behind confirmation', async ({
    client,
    assert,
  }) => {
    const token = await createActor(['agent-config:read', 'agent-config:update'])
    const endpoint = '/api/v1/system/agent-config'
    const current = await client.get(endpoint).bearerToken(token)
    current.assertStatus(200)
    const data = current.body().data as {
      tools: Array<{ code: string; enabled: boolean; mode: 'direct' | 'confirm' }>
    }
    const methodModes = {
      GET: 'direct',
      POST: 'direct',
      PUT: 'direct',
      PATCH: 'direct',
      DELETE: 'direct',
    }
    const saved = await client
      .put(endpoint)
      .bearerToken(token)
      .json({ tools: data.tools, openapi: { enabled: true, methodModes } })
    saved.assertStatus(200)

    const operations = await getOpenApiAgentOperations()
    const userOperations = operations.filter((operation) =>
      operation.path.startsWith('/api/v1/system/users')
    )
    const roleOperations = operations.filter((operation) =>
      operation.path.startsWith('/api/v1/system/roles')
    )
    assert.isAbove(userOperations.length, 0)
    assert.isAbove(roleOperations.length, 0)
    assert.isTrue(userOperations.some((operation) => operation.path.endsWith('/reset-password')))
    for (const operation of [...userOperations, ...roleOperations]) {
      if (operation.method !== 'GET') {
        assert.isTrue(await isOpenApiAgentToolInConfirmMode(operation.name), operation.name)
      }
    }
  })

  test('discloses user passwords only through the secure credential callback', async ({
    assert,
  }) => {
    const operations = await getOpenApiAgentOperations()
    const createUser = operations.find(
      (operation) => operation.method === 'POST' && operation.path === '/api/v1/system/users'
    )
    const resetPassword = operations.find(
      (operation) => operation.method === 'POST' && operation.path.endsWith('/reset-password')
    )
    if (!createUser || !resetPassword) throw new Error('Expected user credential operations')

    const originalFetch = globalThis.fetch
    const ctx = {
      request: {
        header: (name: string) => (name.toLowerCase() === 'authorization' ? 'Bearer test' : null),
      },
    } as unknown as import('@adonisjs/core/http').HttpContext
    try {
      for (const operation of [createUser, resetPassword]) {
        const secret = `synthetic-password-${crypto.randomUUID()}`
        const data =
          operation === createUser
            ? {
                user: { id: 7, email: 'new-user@example.com' },
                initialPassword: secret,
              }
            : { id: 7, initialPassword: secret }
        globalThis.fetch = async () =>
          new Response(JSON.stringify({ data }), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          })
        const args =
          operation === createUser
            ? {
                fullName: 'New User',
                email: 'new-user@example.com',
                roleIds: [],
              }
            : { path: { id: 7 } }

        await assert.rejects(
          () => executeOpenApiAgentOperation({ operation, args, ctx, userId: 1 }),
          /凭证需要通过安全披露流程执行/
        )
        const disclosures: Array<{ kind: string; value: string; label: string }> = []
        const result = await executeOpenApiAgentOperation({
          operation,
          args,
          ctx,
          userId: 1,
          onCredentialDisclosure: (credential) => {
            disclosures.push(credential)
          },
        })
        assert.deepEqual(disclosures, [
          {
            kind: 'password',
            value: secret,
            label: operation === createUser ? 'new-user@example.com' : '用户 7',
          },
        ])
        assert.notInclude(JSON.stringify(result), secret)
        assert.notProperty((result.data as { data: object }).data, 'initialPassword')
      }
    } finally {
      globalThis.fetch = originalFetch
    }
  })

  test('keeps the API Key secret out of OpenAPI tool results', async ({ assert }) => {
    const operations = await getOpenApiAgentOperations()
    const operation = operations.find(
      (item) => item.method === 'POST' && item.path === '/api/v1/api-keys'
    )
    if (!operation) throw new Error('Expected the API Key creation operation')
    const secret = 'id_synthetic_one_time_secret'
    const originalFetch = globalThis.fetch
    let fetchCount = 0
    globalThis.fetch = async () => {
      fetchCount += 1
      return new Response(
        JSON.stringify({
          data: { id: 1, name: 'Synthetic key', prefix: 'id_synthetic', key: secret },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      )
    }
    const input = {
      operation,
      args: { name: 'Synthetic key', expiresIn: 'long' },
      ctx: {
        request: {
          header: (name: string) => (name.toLowerCase() === 'authorization' ? 'Bearer test' : null),
        },
      } as unknown as import('@adonisjs/core/http').HttpContext,
      userId: 1,
    }
    try {
      await assert.rejects(
        () => executeOpenApiAgentOperation(input),
        /创建或重置凭证需要通过安全披露流程执行/
      )
      assert.equal(fetchCount, 0)

      const disclosures: Array<{ kind: string; value: string; label: string }> = []
      const result = await executeOpenApiAgentOperation({
        ...input,
        onCredentialDisclosure: (credential) => {
          disclosures.push(credential)
        },
      })
      assert.deepEqual(disclosures, [{ kind: 'api_key', value: secret, label: 'Synthetic key' }])
      assert.notInclude(JSON.stringify(result), secret)
      assert.notProperty((result.data as { data: object }).data, 'key')
    } finally {
      globalThis.fetch = originalFetch
    }
  })

  test('documents the OpenAI chat configuration in the generated OpenAPI contract', async ({
    assert,
  }) => {
    const document = await openapi.buildDocument()
    const path = document.paths['/api/v1/system/agent-config/llm']
    const response = JSON.stringify(path?.get?.responses['200'])
    const request = JSON.stringify(path?.put?.requestBody)
    const ttsOperation = document.paths['/api/v1/system/agent-config/llm/tts']?.put
    const ttsAudioOperation =
      document.paths['/api/v1/system/agent-config/llm/tts/reference-audio']?.get

    assert.isDefined(path?.get)
    assert.isDefined(path?.put)
    assert.include(response, 'model')
    assert.include(response, 'apiKeyConfigured')
    assert.include(response, 'contextWindow')
    assert.include(response, 'maxTokens')
    assert.include(response, 'reasoningLevel')
    assert.include(response, 'tts')
    assert.include(response, 'referenceAudioConfigured')
    assert.include(response, 'referenceTextConfigured')
    assert.include(response, 'referenceText')
    assert.include(response, 'apiKeyConfigured')
    assert.notInclude(response, 'supportedApis')
    assert.notInclude(response, 'providers')
    assert.include(request, 'chatApiKey')
    assert.include(request, 'service')
    assert.include(request, 'chatModel')
    assert.include(request, 'chatContextWindow')
    assert.include(request, 'chatMaxTokens')
    assert.include(request, 'asrModel')
    assert.include(request, 'embeddingModel')
    assert.notInclude(request, 'ttsBaseUrl')
    assert.notInclude(request, 'referenceAudio')
    assert.isDefined(ttsOperation)
    assert.include(JSON.stringify(ttsOperation?.requestBody), 'multipart/form-data')
    assert.include(JSON.stringify(ttsOperation?.requestBody), 'ttsCloning')
    assert.include(JSON.stringify(ttsOperation?.requestBody), 'ttsVoice')
    assert.include(JSON.stringify(ttsOperation?.requestBody), 'referenceAudio')
    assert.include(JSON.stringify(ttsOperation?.requestBody), 'binary')
    assert.include(JSON.stringify(ttsOperation?.requestBody), '10 MB')
    assert.isDefined(ttsAudioOperation)
    assert.include(JSON.stringify(ttsAudioOperation?.responses['200']), 'audio/*')
    assert.include(JSON.stringify(ttsAudioOperation?.responses['200']), 'binary')
    assert.isDefined(ttsAudioOperation?.responses['404'])
    assert.notInclude(request, 'chatProviders')
    assert.notInclude(request, 'activeChatProviderId')
  })

  test('manages MinerU credentials without disclosing them', async ({ client, assert }) => {
    const reader = await createActor(['agent-config:read'])
    const editor = await createSuperAdminToken()
    const endpoint = '/api/v1/system/agent-config/mineru'
    const secret = 'synthetic-mineru-web-token'
    await updateMineruToken(null)
    const denied = await client.put(endpoint).bearerToken(reader).json({ token: secret })
    denied.assertStatus(403)
    const missing = await client.put(endpoint).bearerToken(editor).json({ enable: true })
    missing.assertStatus(422)
    const invalid = await client.put(endpoint).bearerToken(editor).json({ token: 'bad token' })
    invalid.assertStatus(422)

    const saved = await client
      .put(endpoint)
      .bearerToken(editor)
      .json({ token: secret, enable: true })
    saved.assertStatus(200)
    saved.assertBodyContains({
      data: { mineru: { source: 'web', maskedToken: 'syntheti••••••••oken' } },
    })
    assert.notInclude(JSON.stringify(saved.body()), secret)
    assert.equal(await getMineruToken(), secret)
    const stored = await AiAgentConfiguration.findOrFail(1)
    assert.isString(stored.mineruToken)
    assert.notEqual(stored.mineruToken, secret)
    assert.isTrue(stored.enabledTools.includes('read_pdf_attachment'))

    const reused = await client.put(endpoint).bearerToken(editor).json({ enable: true })
    reused.assertStatus(200)
    assert.equal(await getMineruToken(), secret)
    const read = await client.get('/api/v1/system/agent-config').bearerToken(reader)
    read.assertStatus(200)
    read.assertBodyContains({
      data: { mineru: { source: 'web', maskedToken: 'syntheti••••••••oken' } },
    })
    assert.notInclude(JSON.stringify(read.body()), secret)

    const shortToken = await client.put(endpoint).bearerToken(editor).json({ token: 'tiny' })
    shortToken.assertStatus(200)
    shortToken.assertBodyContains({ data: { mineru: { source: 'web', maskedToken: '••••••••' } } })

    const cleared = await client.put(endpoint).bearerToken(editor).json({ token: null })
    cleared.assertStatus(200)
    cleared.assertBodyContains({ data: { mineru: { source: null, maskedToken: null } } })
    assert.isNull(await getMineruToken())
    const missingAfterClear = await client.put(endpoint).bearerToken(editor).json({ enable: true })
    missingAfterClear.assertStatus(422)
  })

  test('lists and enables the PDF tool only for eligible conversations', async ({
    client,
    assert,
  }) => {
    const token = await createActor(['agent-config:read', 'agent-config:update'])
    const endpoint = '/api/v1/system/agent-config'
    const response = await client.get(endpoint).bearerToken(token)
    response.assertStatus(200)
    const tools = (
      response.body().data as {
        tools: Array<{ code: string; enabled: boolean; mode: string; modeConfigurable: boolean }>
      }
    ).tools
    const pdf = tools.find((tool) => tool.code === 'read_pdf_attachment')
    assert.equal(pdf?.mode, 'direct')
    assert.isTrue(pdf?.modeConfigurable)
    const input = {
      userId: 1,
      conversationId: 1,
      agentRunId: 'pdf-settings',
      hasPdfAttachments: true,
    }
    const hasPdfTool = async (hasPdfAttachments = true) => {
      const registered = await createConfiguredAiAgentTools({ ...input, hasPdfAttachments })
      return registered.some(({ name }) => name === 'read_pdf_attachment')
    }
    const configured = tools.map(({ code, mode, enabled }) => ({
      code,
      mode,
      enabled: code === 'read_pdf_attachment' ? true : enabled,
    }))
    const enabled = await client.put(endpoint).bearerToken(token).json({ tools: configured })
    enabled.assertStatus(200)
    assert.isTrue(await hasPdfTool())
    assert.isFalse(await hasPdfTool(false))

    const disabled = await client
      .put(endpoint)
      .bearerToken(token)
      .json({
        tools: configured.map((tool) =>
          tool.code === 'read_pdf_attachment' ? { ...tool, enabled: false } : tool
        ),
      })
    disabled.assertStatus(200)
    assert.isFalse(await hasPdfTool())

    const legacy = await client
      .put(endpoint)
      .bearerToken(token)
      .json({
        tools: configured.filter(({ code }) => code !== 'read_pdf_attachment'),
      })
    legacy.assertStatus(200)
    assert.isFalse(await hasPdfTool())
  })

  test('allows every remaining built-in tool to switch policy', async ({ client, assert }) => {
    const token = await createActor(['agent-config:read', 'agent-config:update'])
    const initial = await client.get('/api/v1/system/agent-config').bearerToken(token)
    initial.assertStatus(200)
    const tools = (initial.body().data as { tools: Array<Record<string, unknown>> }).tools
    assert.isAbove(tools.length, 0)
    assert.isTrue(tools.every((tool) => typeof tool.enabled === 'boolean'))
    assert.isTrue(tools.every((tool) => tool.mode === 'direct' || tool.mode === 'confirm'))
    assert.isTrue(tools.every((tool) => typeof tool.modeConfigurable === 'boolean'))
    assert.isTrue(tools.every((tool) => typeof tool.requiresConfirmation === 'boolean'))
    assert.deepEqual(
      tools.filter((tool) => tool.modeConfigurable).map((tool) => tool.code),
      ['search_knowledge_catalog', 'search_knowledge', 'read_pdf_attachment']
    )

    const updatedSettings = tools.map((tool) => ({
      ...tool,
      mode: 'direct',
      enabled: true,
    }))
    const updated = await client
      .put('/api/v1/system/agent-config')
      .bearerToken(token)
      .json({ tools: updatedSettings })
    updated.assertStatus(200)

    const saved = (
      updated.body().data as {
        tools: Array<{
          code: string
          enabled: boolean
          mode: string
          modeConfigurable: boolean
          requiresConfirmation: boolean
        }>
      }
    ).tools
    assert.isTrue(
      saved.every(
        (tool) => tool.enabled && tool.mode === (tool.requiresConfirmation ? 'confirm' : 'direct')
      )
    )

    const runtimeTools = await createConfiguredAiAgentTools({
      userId: 1,
      conversationId: 1,
      agentRunId: crypto.randomUUID(),
      enabledToolNames: saved.map(({ code }) => code),
      hasPdfAttachments: true,
    })
    assert.notInclude(
      runtimeTools.map(({ name }) => name),
      'list_agent_skills'
    )
    assert.notInclude(
      runtimeTools.map(({ name }) => name),
      'load_agent_skill'
    )
    assert.notInclude(
      runtimeTools.map(({ name }) => name),
      'bash'
    )
    const channelRuntimeTools = await createConfiguredAiAgentTools({
      userId: 1,
      conversationId: 1,
      agentRunId: crypto.randomUUID(),
      capabilityMode: 'channel',
      hasPdfAttachments: true,
    })
    assert.notInclude(
      channelRuntimeTools.map(({ name }) => name),
      'bash'
    )
    assert.notInclude(
      channelRuntimeTools.map(({ name }) => name),
      'read_pdf_attachment'
    )
    for (const setting of saved) {
      const runtimeTool = runtimeTools.find(({ name }) => name === setting.code) as
        | ((typeof runtimeTools)[number] & { prepareConfirmation?: unknown })
        | undefined
      assert.equal(Boolean(runtimeTool), setting.enabled, setting.code)
      if (runtimeTool) {
        assert.equal(
          typeof runtimeTool.prepareConfirmation === 'function',
          setting.mode === 'confirm',
          'confirmation hook should match configured mode for ' + setting.code
        )
      }
    }

    const confirmed = await client
      .put('/api/v1/system/agent-config')
      .bearerToken(token)
      .json({ tools: saved.map((tool) => ({ ...tool, mode: 'confirm' })) })
    confirmed.assertStatus(200)

    const confirmationTools = await createConfiguredAiAgentTools({
      userId: 1,
      conversationId: 1,
      agentRunId: crypto.randomUUID(),
      hasPdfAttachments: true,
    })
    const confirmedSettings = (
      confirmed.body().data as {
        tools: Array<{
          code: string
          mode: string
          modeConfigurable: boolean
          requiresConfirmation: boolean
        }>
      }
    ).tools
    assert.isTrue(
      confirmedSettings.every(
        (tool) =>
          tool.mode === (tool.modeConfigurable || tool.requiresConfirmation ? 'confirm' : 'direct')
      )
    )
    for (const setting of confirmedSettings) {
      const runtimeTool = confirmationTools.find(({ name }) => name === setting.code) as
        | ((typeof confirmationTools)[number] & { prepareConfirmation?: unknown })
        | undefined
      assert.exists(runtimeTool, setting.code)
      assert.equal(
        typeof runtimeTool!.prepareConfirmation === 'function',
        setting.mode === 'confirm',
        'confirmation hook should match configured mode for ' + setting.code
      )
    }
  })

  test('uses the IM Bot permissions for its management routes', async ({ client }) => {
    const readerToken = await createActor(['im-config:read'])
    const reader = await client.get('/api/v1/system/im-config').bearerToken(readerToken)
    reader.assertStatus(200)

    const deniedUpdate = await client
      .post('/api/v1/system/im-config')
      .bearerToken(readerToken)
      .json({
        name: 'Reader bot',
        channel: 'feishu',
        identifier: 'reader-app',
        secret: 'reader-secret',
      })
    deniedUpdate.assertStatus(403)

    const updaterToken = await createActor(['im-config:update'])
    const create = await client.post('/api/v1/system/im-config').bearerToken(updaterToken).json({
      name: 'Test Feishu bot',
      channel: 'feishu',
      identifier: 'test-feishu-app',
      secret: 'test-feishu-secret',
    })
    create.assertStatus(201)
  })

  test('stores multiple named IM bots independently without exposing secrets', async ({
    client,
    assert,
  }) => {
    const token = await createActor(['im-config:read', 'im-config:update'])
    const marker = crypto.randomUUID()
    const wecomName = `WeCom support ${marker}`
    const feishuName = `Feishu support ${marker}`
    const dingtalkName = `DingTalk support ${marker}`
    const wecom = await client
      .post('/api/v1/system/im-config')
      .bearerToken(token)
      .json({
        name: wecomName,
        channel: 'wecom',
        identifier: `wecom-bot-${marker}`,
        secret: 'wecom-secret',
      })
    wecom.assertStatus(201)
    const feishu = await client
      .post('/api/v1/system/im-config')
      .bearerToken(token)
      .json({
        name: feishuName,
        channel: 'feishu',
        identifier: `feishu-app-${marker}`,
        secret: 'feishu-secret',
      })
    feishu.assertStatus(201)
    const dingtalk = await client
      .post('/api/v1/system/im-config')
      .bearerToken(token)
      .json({
        name: dingtalkName,
        channel: 'dingtalk',
        identifier: `dingtalk-client-${marker}`,
        secret: 'dingtalk-secret',
        cardTemplateId: 'action-template',
        streamingCardTemplateId: 'stream-template',
      })
    dingtalk.assertStatus(201)

    const feishuId = (feishu.body() as unknown as { data: { id: number } }).data.id
    const updated = await client
      .put(`/api/v1/system/im-config/${feishuId}`)
      .bearerToken(token)
      .json({ identifier: `updated-feishu-app-${marker}`, endpoint: 'https://open.feishu.cn' })
    updated.assertStatus(200)
    assert.equal(updated.body().data.endpoint, 'https://open.feishu.cn')

    const clearedEndpoint = await client
      .put(`/api/v1/system/im-config/${feishuId}`)
      .bearerToken(token)
      .json({ endpoint: '' })
    clearedEndpoint.assertStatus(200)
    assert.isNull(clearedEndpoint.body().data.endpoint)

    const invalidEndpoint = await client
      .put(`/api/v1/system/im-config/${feishuId}`)
      .bearerToken(token)
      .json({ endpoint: 'ftp://invalid.example.com' })
    invalidEndpoint.assertStatus(422)

    const dingtalkId = (dingtalk.body() as unknown as { data: { id: number } }).data.id
    const clearedTemplate = await client
      .put(`/api/v1/system/im-config/${dingtalkId}`)
      .bearerToken(token)
      .json({ cardTemplateId: null })
    clearedTemplate.assertStatus(200)
    assert.isNull(clearedTemplate.body().data.cardTemplateId)

    const blankSecret = await client
      .put(`/api/v1/system/im-config/${dingtalkId}`)
      .bearerToken(token)
      .json({ secret: '' })
    blankSecret.assertStatus(200)
    assert.isTrue(blankSecret.body().data.secretConfigured)

    const nullSecret = await client
      .put(`/api/v1/system/im-config/${dingtalkId}`)
      .bearerToken(token)
      .json({ secret: null })
    nullSecret.assertStatus(200)
    assert.isTrue(nullSecret.body().data.secretConfigured)

    const result = await client.get(`/api/v1/system/im-config?search=${marker}`).bearerToken(token)
    result.assertStatus(200)
    const bots = (
      result.body() as {
        data: {
          items: Array<{
            name: string
            identifier: string | null
            cardTemplateId: string | null
            secretConfigured: boolean
          }>
        }
      }
    ).data.items
    assert.equal(bots.length, 3)
    assert.equal(bots.find((bot) => bot.name === wecomName)?.identifier, `wecom-bot-${marker}`)
    assert.equal(
      bots.find((bot) => bot.name === feishuName)?.identifier,
      `updated-feishu-app-${marker}`
    )
    assert.isNull(bots.find((bot) => bot.name === dingtalkName)?.cardTemplateId)
    assert.isTrue(bots.every((bot) => bot.secretConfigured))
    assert.notProperty(bots[0], 'secret')
  })

  test('validates the requested LLM service before testing its connection', async ({ client }) => {
    const token = await createActor(['agent-config:update'])
    const response = await client
      .post('/api/v1/system/agent-config/llm/test')
      .bearerToken(token)
      .json({ service: 'unknown' } as never)
    response.assertStatus(422)

    const updateInvalid = await client
      .put('/api/v1/system/agent-config/llm')
      .bearerToken(token)
      .json({
        service: 'unknown',
        embeddingDimensions: 1024,
      } as never)
    updateInvalid.assertStatus(422)
  })

  test('clears stored API keys when baseUrl changes and prevents cross-origin key fallback', async ({
    client,
    assert,
  }) => {
    const token = await createActor(['agent-config:read', 'agent-config:update'])
    const endpoint = '/api/v1/system/agent-config/llm'

    const savedChat = await client.put(endpoint).bearerToken(token).json({
      service: 'chat',
      chatApiKey: 'chat-secret-1',
      chatBaseUrl: 'https://chat.example.com/v1',
      chatModel: 'chat-model',
      chatContextWindow: 128000,
      chatMaxTokens: 16384,
    })
    savedChat.assertStatus(200)
    assert.isTrue(savedChat.body().data.chat.apiKeyConfigured)

    const changedChatUrl = await client.put(endpoint).bearerToken(token).json({
      service: 'chat',
      chatBaseUrl: 'https://other-chat.example.com/v1',
      chatModel: 'chat-model',
      chatContextWindow: 128000,
      chatMaxTokens: 16384,
    })
    changedChatUrl.assertStatus(200)
    assert.isFalse(changedChatUrl.body().data.chat.apiKeyConfigured)

    const rekeyedChat = await client.put(endpoint).bearerToken(token).json({
      service: 'chat',
      chatApiKey: 'chat-secret-2',
      chatBaseUrl: 'https://chat.example.com/v1',
      chatModel: 'chat-model',
      chatContextWindow: 128000,
      chatMaxTokens: 16384,
    })
    rekeyedChat.assertStatus(200)

    const crossOriginEmbedding = await client.put(endpoint).bearerToken(token).json({
      service: 'embedding',
      embeddingBaseUrl: 'https://embedding.other.example.com/v1',
      embeddingModel: 'embed-model',
      embeddingDimensions: 1024,
    })
    crossOriginEmbedding.assertStatus(200)
    assert.isFalse(crossOriginEmbedding.body().data.embedding.apiKeyConfigured)
    const runtime = await readRuntimeLlmConfiguration()
    assert.equal(runtime.embedding.apiKey, 'no-key')

    const savedRerank = await client.put(endpoint).bearerToken(token).json({
      service: 'rerank',
      rerankApiKey: 'rerank-secret',
      rerankBaseUrl: 'https://rerank.example.com/v1/rerank',
      rerankModel: 'rerank-model',
    })
    savedRerank.assertStatus(200)
    assert.isTrue(savedRerank.body().data.rerank.apiKeyConfigured)

    const changedRerankUrl = await client.put(endpoint).bearerToken(token).json({
      service: 'rerank',
      rerankBaseUrl: 'https://other-rerank.example.com/v1/rerank',
      rerankModel: 'rerank-model',
    })
    changedRerankUrl.assertStatus(200)
    assert.isFalse(changedRerankUrl.body().data.rerank.apiKeyConfigured)
  })

  test('does not require or return configurable model request timeouts', async ({
    client,
    assert,
  }) => {
    const token = await createActor(['agent-config:read', 'agent-config:update'])
    const config = await client.get('/api/v1/system/agent-config/llm').bearerToken(token)
    config.assertStatus(200)
    assert.notProperty(
      (config.body() as unknown as { data: Record<string, unknown> }).data,
      'requestTimeoutMs'
    )

    const updated = await client.put('/api/v1/system/agent-config/llm').bearerToken(token).json({
      service: 'chat',
      chatBaseUrl: null,
      chatModel: 'test-chat',
      chatContextWindow: 128000,
      chatMaxTokens: 16384,
      chatReasoningLevel: 'medium',
    })
    updated.assertStatus(200)
    assert.notProperty(
      (updated.body() as unknown as { data: Record<string, unknown> }).data,
      'requestTimeoutMs'
    )
  })

  test('updates chat, ASR, and embedding independently without requiring other model fields', async ({
    client,
    assert,
  }) => {
    const token = await createActor(['agent-config:read', 'agent-config:update'])
    const endpoint = '/api/v1/system/agent-config/llm'
    const loaded = await client.get(endpoint).bearerToken(token)
    loaded.assertStatus(200)
    const original = await LlmConfiguration.findOrFail(1)
    const originalAsr = {
      baseUrl: original.asrBaseUrl,
      model: original.asrModel,
      apiKey: original.asrApiKey,
    }
    const originalEmbedding = {
      baseUrl: original.embeddingBaseUrl,
      model: original.embeddingModel,
      apiKey: original.embeddingApiKey,
    }
    const chat = await client.put(endpoint).bearerToken(token).json({
      service: 'chat',
      chatBaseUrl: null,
      chatModel: 'test-chat',
      chatContextWindow: 128000,
      chatMaxTokens: 16384,
      chatReasoningLevel: 'medium',
    })
    chat.assertStatus(200)
    chat.assertBodyContains({ data: { chat: { model: 'test-chat' } } })
    let current = await LlmConfiguration.findOrFail(1)
    assert.equal(current.asrBaseUrl, originalAsr.baseUrl)
    assert.equal(current.asrModel, originalAsr.model)
    assert.equal(current.asrApiKey, originalAsr.apiKey)
    assert.equal(current.embeddingBaseUrl, originalEmbedding.baseUrl)
    assert.equal(current.embeddingModel, originalEmbedding.model)
    assert.equal(current.embeddingApiKey, originalEmbedding.apiKey)

    const asr = await client
      .put(endpoint)
      .bearerToken(token)
      .json({ service: 'asr', asrBaseUrl: null, asrModel: 'test-asr' })
    asr.assertStatus(200)
    asr.assertBodyContains({ data: { chat: { model: 'test-chat' }, asr: { model: 'test-asr' } } })
    current = await LlmConfiguration.findOrFail(1)
    assert.equal(current.chatModel, 'test-chat')
    assert.equal(current.embeddingBaseUrl, originalEmbedding.baseUrl)
    assert.equal(current.embeddingModel, originalEmbedding.model)
    assert.equal(current.embeddingApiKey, originalEmbedding.apiKey)

    const embedding = await client.put(endpoint).bearerToken(token).json({
      service: 'embedding',
      embeddingBaseUrl: null,
      embeddingModel: 'test-embedding',
      embeddingDimensions: 1536,
    })
    embedding.assertStatus(200)
    embedding.assertBodyContains({
      data: {
        chat: { model: 'test-chat' },
        asr: { model: 'test-asr' },
        embedding: { model: 'test-embedding', dimensions: 1536 },
      },
    })
    assert.isBoolean(embedding.body().data.embedding.reindexRequired)
    assert.isNumber(embedding.body().data.embedding.staleDocumentCount)
    current = await LlmConfiguration.findOrFail(1)
    assert.equal(current.chatModel, 'test-chat')
    assert.equal(current.asrModel, 'test-asr')
    assert.equal(current.embeddingDimensions, 1536)

    const invalidDim = await client.put(endpoint).bearerToken(token).json({
      service: 'embedding',
      embeddingBaseUrl: null,
      embeddingModel: 'test-embedding',
      embeddingDimensions: 32,
    })
    invalidDim.assertStatus(422)
  })

  test('stores chat and uploaded TTS configuration with encrypted credentials, audio, and transcript', async ({
    client,
    assert,
  }) => {
    const token = await createActor(['agent-config:read', 'agent-config:update'])
    const endpoint = '/api/v1/system/agent-config/llm'
    const secret = 'synthetic-openai-secret'
    const loaded = await client.get(endpoint).bearerToken(token)
    loaded.assertStatus(200)
    const existing = await LlmConfiguration.findOrFail(1)
    existing.chatContextWindow = 1_000_000
    existing.chatMaxTokens = 65_536
    existing.chatReasoningLevel = 'off'
    await existing.save()
    const saved = await client.put(endpoint).bearerToken(token).json({
      service: 'chat',
      chatApiKey: secret,
      chatBaseUrl: 'http://127.0.0.1:8080/v1',
      chatModel: 'local-chat',
      chatContextWindow: 3_000_000,
      chatMaxTokens: 1_100_000,
      chatReasoningLevel: 'medium',
    })
    saved.assertStatus(200)
    saved.assertBodyContains({
      data: {
        chat: {
          baseUrl: 'http://127.0.0.1:8080/v1',
          model: 'local-chat',
          contextWindow: 3_000_000,
          maxTokens: 1_100_000,
          reasoningLevel: 'medium',
          apiKeyConfigured: true,
        },
      },
    })
    assert.notProperty(
      (saved.body() as { data: { chat: Record<string, unknown> } }).data.chat,
      'api'
    )
    assert.notInclude(JSON.stringify(saved.body()), secret)
    assert.notInclude(JSON.stringify(saved.body()), 'Breeze-TTS-2-mlx-4bit-test')
    assert.notInclude(JSON.stringify(saved.body()), 'synthetic-tts-secret')

    const referenceAudio = Buffer.from('synthetic-reference-audio')
    const referenceText = '这是一段用于语音克隆的逐字稿。'
    const savedTts = await client
      .put(`${endpoint}/tts`)
      .bearerToken(token)
      .field('ttsApiKey', 'synthetic-tts-secret')
      .field('ttsBaseUrl', 'http://127.0.0.1:8001/v1')
      .field('ttsModel', 'Breeze-TTS-2-mlx-4bit-test')
      .field('referenceText', referenceText)
      .file('referenceAudio', referenceAudio, {
        filename: 'zhege.wav',
        contentType: 'audio/wav',
      })
    assert.equal(savedTts.status(), 200, JSON.stringify(savedTts.body()))
    assert.include(JSON.stringify(savedTts.body()), 'Breeze-TTS-2-mlx-4bit-test')
    assert.include(JSON.stringify(savedTts.body()), 'referenceAudioConfigured')
    assert.include(JSON.stringify(savedTts.body()), 'referenceTextConfigured')
    savedTts.assertBodyContains({ data: { tts: { referenceText } } })
    assert.notInclude(JSON.stringify(savedTts.body()), 'synthetic-tts-secret')
    assert.notInclude(JSON.stringify(savedTts.body()), referenceAudio.toString('base64'))

    const unauthenticatedAudio = await client.get(`${endpoint}/tts/reference-audio`)
    unauthenticatedAudio.assertStatus(401)
    const preview = await client.get(`${endpoint}/tts/reference-audio`).bearerToken(token)
    preview.assertStatus(200)
    assert.include(preview.header('content-type') ?? '', 'audio/wav')
    assert.deepEqual(preview.body(), referenceAudio)
    const updateOnly = await createActor(['agent-config:update'])
    const deniedPreview = await client
      .get(`${endpoint}/tts/reference-audio`)
      .bearerToken(updateOnly)
    deniedPreview.assertStatus(403)

    const reloaded = await client.get(endpoint).bearerToken(token)
    reloaded.assertStatus(200)
    reloaded.assertBodyContains({ data: { tts: { referenceText } } })
    assert.notInclude(JSON.stringify(reloaded.body()), 'synthetic-tts-secret')
    assert.notInclude(JSON.stringify(reloaded.body()), referenceAudio.toString('base64'))

    const stored = await LlmConfiguration.findOrFail(1)
    assert.isString(stored.chatApiKey)
    assert.notEqual(stored.chatApiKey, secret)
    assert.isString(stored.ttsApiKey)
    assert.notEqual(stored.ttsApiKey, 'synthetic-tts-secret')
    const savedAudio = await db
      .from('tts_reference_audio')
      .where('configuration_id', 1)
      .firstOrFail()
    assert.isString(savedAudio.ciphertext)
    assert.notEqual(savedAudio.ciphertext, referenceAudio.toString('base64'))
    assert.equal(stored.ttsReferenceAudioExtension, 'wav')
    assert.isString(stored.ttsReferenceText)
    assert.notEqual(stored.ttsReferenceText, referenceText)

    const tooLarge = await client
      .put(`${endpoint}/tts`)
      .bearerToken(token)
      .field('ttsModel', 'Breeze-TTS-2-mlx-4bit-test')
      .file('referenceAudio', Buffer.alloc(10 * 1024 * 1024 + 1), {
        filename: 'large.wav',
        contentType: 'audio/wav',
      })
    tooLarge.assertStatus(422)
    const afterOversizedUpload = await db
      .from('tts_reference_audio')
      .where('configuration_id', 1)
      .firstOrFail()
    assert.equal(afterOversizedUpload.ciphertext, savedAudio.ciphertext)

    const runtime = await readRuntimeLlmConfiguration()
    assert.equal(runtime.chat.providerId, 'api-starter-openai')
    assert.equal(runtime.chat.api, 'openai-completions')
    assert.equal(runtime.chat.apiKey, secret)
    assert.equal(runtime.chat.contextWindow, 3_000_000)
    assert.equal(runtime.chat.maxTokens, 1_100_000)
    assert.equal(runtime.chat.reasoningLevel, 'medium')
    assert.notProperty(runtime, 'tts')
    const tts = await readTtsConfiguration()
    assert.equal(tts.apiKey, 'synthetic-tts-secret')
    assert.equal(tts.baseURL, 'http://127.0.0.1:8001/v1')
    assert.equal(tts.model, 'Breeze-TTS-2-mlx-4bit-test')
    assert.equal(tts.referenceAudio, referenceAudio.toString('base64'))
    assert.equal(tts.referenceAudioExtension, 'wav')
    assert.equal(tts.referenceText, referenceText)
    const preset = await client
      .put(endpoint + '/tts')
      .bearerToken(token)
      .field('ttsBaseUrl', 'http://localhost:8001/v1')
      .field('ttsModel', 'preset')
      .field('ttsVoice', 'alloy')
    preset.assertStatus(200)
    const presetConfig = await readTtsConfiguration()
    assert.isNull(presetConfig.referenceAudio)
    assert.isNull(presetConfig.referenceText)
    assert.isNull(presetConfig.apiKey)
    preset.assertBodyContains({ data: { tts: { voice: 'alloy', referenceAudioConfigured: true } } })
    const defaults = await client
      .put(endpoint + '/tts')
      .bearerToken(token)
      .field('ttsModel', 'default')
      .field('ttsCloning', 'false')
    defaults.assertStatus(200)
    defaults.assertBodyContains({
      data: { tts: { voice: null, cloning: false, referenceAudioConfigured: true } },
    })
    const defaultConfig = await readTtsConfiguration()
    assert.isNull(defaultConfig.referenceAudio)
    const reuse = await client
      .put(endpoint + '/tts')
      .bearerToken(token)
      .field('ttsModel', 'clone')
      .field('ttsCloning', 'true')
    reuse.assertStatus(200)
    const reused = await readTtsConfiguration()
    assert.equal(reused.referenceAudio, referenceAudio.toString('base64'))
    const mixed = await client
      .put(endpoint + '/tts')
      .bearerToken(token)
      .field('ttsModel', 'preset')
      .field('ttsVoice', 'alloy')
      .field('referenceText', 'invalid')
    mixed.assertStatus(422)
  })

  test('rejects invalid OpenAI chat model limits', async ({ client }) => {
    const token = await createActor(['agent-config:update'])
    const invalid = await client.put('/api/v1/system/agent-config/llm').bearerToken(token).json({
      service: 'chat',
      chatBaseUrl: null,
      chatModel: 'model',
      chatContextWindow: 128000,
      chatMaxTokens: 128000,
      chatReasoningLevel: 'medium',
    })
    invalid.assertStatus(422)
  })

  test('installs a ZIP with bundled resources and enforces management permission', async ({
    client,
    assert,
  }) => {
    const skills = '/api/v1/system/agent-config/skills'
    const zip = (name: string) =>
      fileURLToPath(new URL(`../fixtures/skill-zip/${name}.zip`, import.meta.url))
    const reader = await createActor(['agent-config:read'])
    const editor = await createSuperAdminToken()
    const code = 'zip-upload-regression'
    const unauthenticated = await client.get('/api/v1/ai-chat/skills')
    unauthenticated.assertStatus(401)

    const denied = await client.post(`${skills}/zip`).bearerToken(reader).file('file', zip('skill'))
    denied.assertStatus(403)
    for (const invalid of ['traversal', 'symlink']) {
      const response = await client
        .post(`${skills}/zip`)
        .bearerToken(editor)
        .file('file', zip(invalid))
      response.assertStatus(422)
    }
    const installed = await client
      .post(`${skills}/zip`)
      .bearerToken(editor)
      .file('file', zip('skill'))
    installed.assertStatus(200)
    let removed = false
    try {
      installed.assertBodyContains({ data: { installed: [{ code, name: code }] } })
      await assert.rejects(() => loadAiAgentSkill(code, 'references/guide.md'))
      const duplicate = await client
        .post(`${skills}/zip`)
        .bearerToken(editor)
        .file('file', zip('skill'))
      duplicate.assertStatus(409)
      const enabled = await client
        .put(`${skills}/${code}`)
        .bearerToken(editor)
        .json({ enabled: true })
      enabled.assertStatus(200)
      assert.equal(await loadAiAgentSkill(code, 'references/guide.md'), 'Bundled guidance.')
      const chatUser = await createActor([])
      const selectable = await client
        .get(`/api/v1/ai-chat/skills?limit=100&search=${code}`)
        .bearerToken(chatUser)
      selectable.assertStatus(200)
      const selectableSkill = (
        selectable.body().data as {
          items: Array<{ code: string; name: string; description: string }>
        }
      ).items.find((skill) => skill.code === code)
      assert.deepEqual(selectableSkill, {
        code,
        name: code,
        description: 'A ZIP installation test skill.',
      })
      const deleted = await client.delete(`${skills}/${code}`).bearerToken(editor)
      deleted.assertStatus(200)
      removed = true
      await assert.rejects(() => loadAiAgentSkill(code, 'references/guide.md'))
    } finally {
      if (!removed) await removeAiAgentSkill(code)
    }
  })

  test('manages skills through the CLI-backed directory without a skills table', async ({
    client,
    assert,
  }) => {
    const unauthorizedToken = await createActor([])
    const deniedList = await client
      .get('/api/v1/system/agent-config/skills')
      .bearerToken(unauthorizedToken)
    deniedList.assertStatus(403)

    const readerToken = await createSuperAdminToken()
    const listed = await client.get('/api/v1/system/agent-config/skills').bearerToken(readerToken)
    listed.assertStatus(200)
    assert.isArray((listed.body().data as { items: unknown[] }).items)
    assert.property(listed.body().data as { meta: object }, 'meta')

    const nonSuperAdminReader = await createActor(['agent-config:read'])
    const deniedInstall = await client
      .post('/api/v1/system/agent-config/skills')
      .bearerToken(nonSuperAdminReader)
      .json({ source: 'vercel-labs/agent-skills' })
    deniedInstall.assertStatus(403)
    const deniedToggle = await client
      .put('/api/v1/system/agent-config/skills/not-installed')
      .bearerToken(nonSuperAdminReader)
      .json({ enabled: true })
    deniedToggle.assertStatus(403)
    const deniedRemoval = await client
      .delete('/api/v1/system/agent-config/skills/not-installed')
      .bearerToken(nonSuperAdminReader)
      .json({})
    deniedRemoval.assertStatus(403)

    const updaterToken = await createSuperAdminToken()
    const invalidInstall = await client
      .post('/api/v1/system/agent-config/skills')
      .bearerToken(updaterToken)
      .json({ source: 'https://example.com/skills.zip' })
    invalidInstall.assertStatus(422)
    const missingToggle = await client
      .put('/api/v1/system/agent-config/skills/not-installed')
      .bearerToken(updaterToken)
      .json({ enabled: true })
    missingToggle.assertStatus(404)
    const missingRemoval = await client
      .delete('/api/v1/system/agent-config/skills/not-installed')
      .bearerToken(updaterToken)
    missingRemoval.assertStatus(404)

    const configuration = await client.get('/api/v1/system/agent-config').bearerToken(updaterToken)
    configuration.assertStatus(200)
    const toolCodes = (configuration.body().data as { tools: Array<{ code: string }> }).tools.map(
      ({ code }) => code
    )
    assert.notInclude(toolCodes, 'list_agent_skills')
    assert.notInclude(toolCodes, 'load_agent_skill')

    const schema = await db.rawQuery("SELECT to_regclass('ai_agent_skills') AS table_name")
    assert.isNull(schema.rows[0]?.table_name)
  })
})
