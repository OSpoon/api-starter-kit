import testUtils from '@adonisjs/core/services/test_utils'
import openapi from '@foadonis/openapi/services/main'
import { test } from '@japa/runner'

import AiWorkflow from '#models/ai_workflow'
import DataSource from '#models/data_source'
import Permission from '#models/permission'
import Role from '#models/role'
import User from '#models/user'
import { invalidateRuntime, resolveRuntime } from '#nl2sql/datasource/runtime'
import { NL2SQL_WORKFLOW_CODE, nl2sqlWorkflowGraph } from '#nl2sql/query/builtin_workflow'
import { executeNl2SqlQuery } from '#nl2sql/query/run_nl2sql_query'
import { createNl2SqlWorkflowTools } from '#nl2sql/tools/workflow_tools'
import { startWorkflowRun } from '#services/ai_workflow_runner_service'
import { updateLlmConfiguration } from '#services/llm_configuration_service'

async function actor(codes: string[]) {
  const user = await User.create({
    fullName: 'Workflow Test',
    email: `${crypto.randomUUID()}@example.local`,
    password: 'Password123!',
  })
  const role = await Role.create({
    code: crypto.randomUUID(),
    name: 'Workflow Test',
    isSystem: false,
  })
  const permissions = await Permission.query().whereIn('code', codes)
  await role.related('permissions').attach(permissions.map((permission) => permission.id))
  await user.related('roles').attach([role.id])
  return user
}

async function source(userId: number) {
  const ds = new DataSource()
  ds.fill({
    userId,
    name: 'Warehouse',
    type: 'external',
    dialect: 'postgres',
    host: '127.0.0.1',
    port: 5432,
    database: 'workflow_fixture',
    username: 'readonly',
    businessSchema: 'public',
    tableAllowlist: ['orders'],
    status: 'active',
  })
  ds.setPassword('fixture-secret')
  await ds.save()
  return ds
}

test.group('Built-in NL2SQL workflow', (group) => {
  group.each.setup(() => testUtils.db().wrapInGlobalTransaction())

  test('migration provisions an ownerless published workflow; editing is allowed, deletion is refused', async ({
    client,
    assert,
  }) => {
    const user = await actor(['ai-workflows:read', 'ai-workflows:manage'])
    const outsider = await actor([])
    const workflow = await AiWorkflow.findByOrFail('code', NL2SQL_WORKFLOW_CODE)
    assert.isTrue(workflow.isBuiltin)
    assert.isNull(workflow.userId)
    assert.isNotNull(workflow.publishedGraph)
    const nodeIds = new Set(nl2sqlWorkflowGraph.nodes.map((node) => node.id))
    assert.isTrue(
      nl2sqlWorkflowGraph.edges.every(
        (edge) => nodeIds.has(edge.source) && nodeIds.has(edge.target)
      )
    )
    assert.deepEqual(
      nl2sqlWorkflowGraph.edges
        .filter((edge) => edge.source === 'execute')
        .map((edge) => [edge.sourceHandle, edge.target]),
      [
        [undefined, 'end'],
        ['error', 'attempt'],
      ]
    )
    const shown = await client.get(`/api/v1/system/ai-workflows/${workflow.id}`).loginAs(user)
    shown.assertStatus(200)
    assert.isTrue(shown.body().data.isBuiltin)
    const edited = await client
      .put(`/api/v1/system/ai-workflows/${workflow.id}`)
      .loginAs(user)
      .json({ name: '自定义问数', isBuiltin: false })
    edited.assertStatus(200)
    assert.isTrue(edited.body().data.isBuiltin)
    const denied = await client
      .delete(`/api/v1/system/ai-workflows/${workflow.id}`)
      .loginAs(outsider)
    denied.assertStatus(403)
    const deleted = await client.delete(`/api/v1/system/ai-workflows/${workflow.id}`).loginAs(user)
    deleted.assertStatus(409)
    await workflow.refresh()
    assert.isNull(workflow.deletedAt)
    const document = await openapi.buildDocument()
    const path = document.paths['/api/v1/system/ai-workflows/{id}']
    assert.include(JSON.stringify(path?.get?.responses['200']), 'isBuiltin')
    assert.property(path?.delete?.responses ?? {}, '409')
    assert.isNotEmpty(path?.delete?.security)
  })

  test('all decomposed tools reject a caller without query permission', async ({ assert }) => {
    const user = await actor(['nl2sql:read'])
    const tools = createNl2SqlWorkflowTools({
      userId: user.id,
      conversationId: 0,
      agentRunId: 'denied',
    })
    for (const tool of tools) await assert.rejects(() => tool.execute('denied', {}), /nl2sql:query/)
  })

  test('validates decomposed tool inputs and rechecks source status and permission on every call', async ({
    assert,
  }) => {
    const user = await actor(['nl2sql:query'])
    const ds = await source(user.id)
    const tools = createNl2SqlWorkflowTools({
      userId: user.id,
      conversationId: 0,
      agentRunId: 'revalidate',
    })
    const execute = tools.find((tool) => tool.name === 'execute_nl2sql_query')!
    await assert.rejects(() =>
      execute.execute('invalid', { dataSourceId: ds.id, sql: '', previewLimit: 100 })
    )
    ds.status = 'disabled'
    await ds.save()
    await assert.rejects(
      () => execute.execute('disabled', { dataSourceId: ds.id, sql: 'SELECT 1' }),
      /已禁用/
    )
    await user.related('roles').detach()
    const catalog = tools.find((tool) => tool.name === 'list_nl2sql_datasources')!
    await assert.rejects(() => catalog.execute('revoked', {}), /nl2sql:query/)
  })

  test('SQL execution rejects writes and disallowed tables, bounds and redacts results', async ({
    assert,
  }) => {
    const user = await actor(['nl2sql:query'])
    const ds = await source(user.id)
    const runtime = resolveRuntime(ds)
    let executed = ''
    runtime.executor.execute = async (sql) => {
      executed = sql
      return {
        columns: ['password', 'name'],
        rows: [['secret', 'x'.repeat(3000)]],
        rowCount: 1,
        previewRowCount: 1,
        previewLimit: 20,
        truncated: false,
        executionTimeMs: 1,
      }
    }
    try {
      await assert.rejects(() => executeNl2SqlQuery({ dataSource: ds, sql: 'DELETE FROM orders' }))
      await assert.rejects(() => executeNl2SqlQuery({ dataSource: ds, sql: 'SELECT * FROM users' }))
      assert.equal(executed, '')
      const output = await executeNl2SqlQuery({
        dataSource: ds,
        sql: 'SELECT * FROM orders -- trailing comment',
      })
      assert.include(executed, '-- trailing comment\n) AS nl2sql_result LIMIT 201')
      assert.equal(output.rows[0]?.[0], '[redacted]')
      assert.equal(String(output.rows[0]?.[1]).length, 2000)
    } finally {
      invalidateRuntime(ds.id)
    }
  })

  test('published graph performs source selection, retries with feedback, succeeds after an error and stops at its bound', async ({
    assert,
  }) => {
    const user = await actor(['nl2sql:query'])
    const ds = await source(user.id)
    const workflow = await AiWorkflow.findByOrFail('code', NL2SQL_WORKFLOW_CODE)
    workflow.publishedGraph = nl2sqlWorkflowGraph
    const runtime = resolveRuntime(ds)
    runtime.schemaStore.search = async () => ['orders(id integer)']
    let queryCount = 0
    let alwaysFail = false
    runtime.executor.execute = async () => {
      queryCount++
      if (queryCount === 1 || alwaysFail)
        throw Object.assign(new Error('row value secret must not leak'), { code: '42703' })
      return {
        columns: ['id'],
        rows: [[1]],
        rowCount: 1,
        previewRowCount: 1,
        previewLimit: 20,
        truncated: false,
        executionTimeMs: 1,
      }
    }
    await updateLlmConfiguration({
      service: 'chat',
      chatModel: 'fixture-model',
      chatBaseUrl: 'http://model.invalid/v1',
      chatApiKey: 'fixture-key',
      chatContextWindow: 4096,
      chatMaxTokens: 1000,
    })
    const originalFetch = globalThis.fetch
    const prompts: string[] = []
    globalThis.fetch = async (_input, init) => {
      const body = JSON.parse(String(init?.body)) as {
        messages: Array<{ content: string | Array<{ text?: string }> }>
      }
      const prompt = body.messages
        .map((message) =>
          typeof message.content === 'string'
            ? message.content
            : message.content.map((part) => part.text ?? '').join('')
        )
        .join('\n')
      prompts.push(prompt)
      const content = prompt.includes('可用数据源：')
        ? JSON.stringify({ dataSourceId: ds.id })
        : JSON.stringify({ sql: 'SELECT id FROM orders LIMIT 20' })
      const sse = [
        `data: ${JSON.stringify({
          id: 'chatcmpl-fixture',
          object: 'chat.completion.chunk',
          created: Math.floor(Date.now() / 1000),
          model: 'fixture-model',
          choices: [{ index: 0, delta: { role: 'assistant', content }, finish_reason: 'stop' }],
        })}`,
        `data: ${JSON.stringify({
          id: 'chatcmpl-fixture',
          object: 'chat.completion.chunk',
          created: Math.floor(Date.now() / 1000),
          model: 'fixture-model',
          choices: [],
          usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
        })}`,
        'data: [DONE]',
        '',
      ].join('\n\n')
      return new Response(sse, {
        status: 200,
        headers: { 'Content-Type': 'text/event-stream' },
      })
    }
    try {
      const run = await startWorkflowRun(
        workflow,
        user.id,
        { question: '订单数量', dataSourceId: 0 },
        { usePublished: true }
      )
      assert.equal(run.status, 'completed', run.error ?? '')
      const output = JSON.parse(run.output ?? '{}')
      assert.equal(output.dataSourceId, ds.id)
      assert.equal(output.attempts, 2)
      assert.equal(queryCount, 2)
      assert.isTrue(prompts.some((prompt) => prompt.includes('表或字段不存在')))
      assert.isFalse(prompts.some((prompt) => prompt.includes('row value secret')))
      alwaysFail = true
      queryCount = 0
      const failed = await startWorkflowRun(
        workflow,
        user.id,
        { question: '订单数量', dataSourceId: ds.id },
        { usePublished: true }
      )
      assert.equal(failed.status, 'failed')
      assert.equal(queryCount, 3)
      assert.include(failed.error ?? '', '尝试次数已耗尽')
      const controller = new AbortController()
      controller.abort()
      const cancelled = await startWorkflowRun(
        workflow,
        user.id,
        { question: '订单数量', dataSourceId: ds.id },
        { usePublished: true, signal: controller.signal }
      )
      assert.equal(cancelled.status, 'cancelled')
      assert.equal(queryCount, 3)

      queryCount = 0
      runtime.executor.execute = async () => {
        queryCount++
        throw Object.assign(new Error('connection secret'), { code: 'ECONNRESET' })
      }
      const disconnected = await startWorkflowRun(
        workflow,
        user.id,
        { question: '订单数量', dataSourceId: ds.id },
        { usePublished: true }
      )
      assert.equal(disconnected.status, 'failed')
      assert.equal(queryCount, 1)
      assert.notInclude(disconnected.error ?? '', 'connection secret')
    } finally {
      globalThis.fetch = originalFetch
      invalidateRuntime(ds.id)
    }
  })
})
