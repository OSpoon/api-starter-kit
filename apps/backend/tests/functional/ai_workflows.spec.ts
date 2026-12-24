import testUtils from '@adonisjs/core/services/test_utils'
import { test } from '@japa/runner'

import { aiWorkflowActions } from '#ai/actions/ai_workflow_actions'
import { createRunAiWorkflowTool } from '#ai/tools/run_ai_workflow'
import AiWorkflow from '#models/ai_workflow'
import Role from '#models/role'
import User from '#models/user'
import { generateInitialPassword } from '#security/user_credentials'
import { startWorkflowRun } from '#services/ai_workflow_runner_service'

test.group('AI Workflows (Production E2E)', (group) => {
  group.each.setup(() => testUtils.db().wrapInGlobalTransaction())

  async function createSuperAdmin() {
    const role = await Role.findByOrFail('code', 'super-admin')
    const user = await User.create({
      fullName: 'Workflow Super Admin',
      email: `wf-admin-${Date.now()}-${Math.random()}@example.local`,
      password: generateInitialPassword(),
    })
    await user.related('roles').sync([role.id])
    const token = await User.accessTokens.create(user)
    return { user, bearer: token.value!.release() }
  }
  test('unauthenticated requests return 401', async ({ client }) => {
    const listRes = await client.get('/api/v1/system/ai-workflows')
    listRes.assertStatus(401)

    const toolsRes = await client.get('/api/v1/system/ai-workflows/tools')
    toolsRes.assertStatus(401)
  })

  test('user without ai-workflows permissions receives 403 on read, tools, manage, and run', async ({
    client,
  }) => {
    const limitedUser = await User.create({
      fullName: 'Workflow Denied User',
      email: `wf-denied-${Date.now()}@example.local`,
      password: 'Password123!',
    })

    try {
      const token = await User.accessTokens.create(limitedUser)
      const bearer = token.value!.release()

      const listRes = await client.get('/api/v1/system/ai-workflows').bearerToken(bearer)
      listRes.assertStatus(403)

      const toolsRes = await client.get('/api/v1/system/ai-workflows/tools').bearerToken(bearer)
      toolsRes.assertStatus(403)

      const createRes = await client
        .post('/api/v1/system/ai-workflows')
        .bearerToken(bearer)
        .json({ code: `denied-${Date.now()}`, name: 'Denied WF' })
      createRes.assertStatus(403)

      const runRes = await client
        .post('/api/v1/system/ai-workflows/1/run')
        .bearerToken(bearer)
        .json({ input: {} })
      runRes.assertStatus(403)
    } finally {
      await limitedUser.delete()
    }
  })

  test('super-admin can list registered workflow tools', async ({ client, assert }) => {
    const { bearer } = await createSuperAdmin()

    const toolsRes = await client.get('/api/v1/system/ai-workflows/tools').bearerToken(bearer)
    toolsRes.assertStatus(200)
    const items = (toolsRes.body().data as { items: Array<{ name: string }> }).items
    assert.isArray(items)
    assert.isAbove(items.length, 0)
  })

  test('condition dual handles (true/false), conflict 409, suspend/resume, and trace durationMs', async ({
    client,
    assert,
  }) => {
    const { user, bearer } = await createSuperAdmin()

    const code = `prod-wf-${Date.now()}`
    const payload = {
      code,
      name: '生产验证分支工作流',
      status: 'enabled',
      graph: {
        nodes: [
          {
            id: 'start-1',
            type: 'start',
            label: '开始',
            position: { x: 80, y: 180 },
            data: { inputSchema: [{ key: 'status', label: 'status', type: 'string' }] },
          },
          {
            id: 'cond-1',
            type: 'condition',
            label: '状态判断',
            position: { x: 440, y: 180 },
            data: { expression: 'status == ok' },
          },
          {
            id: 'confirm-1',
            type: 'confirm',
            label: '人工审批',
            position: { x: 800, y: 100 },
            data: { prompt: '确认放行？' },
          },
          {
            id: 'end-true',
            type: 'end',
            label: '放行结束',
            position: { x: 1160, y: 100 },
            data: { output: 'APPROVED:{{status}}' },
          },
          {
            id: 'end-false',
            type: 'end',
            label: '拦截结束',
            position: { x: 800, y: 320 },
            data: { output: 'BLOCKED:{{status}}' },
          },
        ],
        edges: [
          { id: 'e1', source: 'start-1', target: 'cond-1' },
          { id: 'e-true', source: 'cond-1', sourceHandle: 'true', target: 'confirm-1' },
          { id: 'e-confirm', source: 'confirm-1', target: 'end-true' },
          { id: 'e-false', source: 'cond-1', sourceHandle: 'false', target: 'end-false' },
        ],
      },
    }

    const createRes = await client
      .post('/api/v1/system/ai-workflows')
      .bearerToken(bearer)
      .json(payload)
    createRes.assertStatus(201)
    const workflowId = (createRes.body().data as { id: number }).id

    const dupRes = await client
      .post('/api/v1/system/ai-workflows')
      .bearerToken(bearer)
      .json(payload)
    dupRes.assertStatus(409)

    try {
      // Saving draft with empty string fields in node.data must succeed (no Vine "must be defined" error)
      const updateRes = await client
        .put(`/api/v1/system/ai-workflows/${workflowId}`)
        .bearerToken(bearer)
        .json({
          graph: {
            ...payload.graph,
            nodes: payload.graph.nodes.map((n) =>
              n.id === 'start-1' ? { ...n, data: { prompt: '', toolName: '' } } : n
            ),
          },
        })
      updateRes.assertStatus(200)

      const trueRunRes = await client
        .post(`/api/v1/system/ai-workflows/${workflowId}/run`)
        .bearerToken(bearer)
        .json({ input: { status: 'ok' } })
      trueRunRes.assertStatus(200)
      assert.equal(trueRunRes.body().data.status, 'waiting_confirmation')
      const trueRunId = (trueRunRes.body().data as { id: number }).id

      const resumeRes = await client
        .post(`/api/v1/system/ai-workflows/runs/${trueRunId}/resume`)
        .bearerToken(bearer)
        .json({ approved: true, comment: 'LGTM' })
      resumeRes.assertStatus(200)
      assert.equal(resumeRes.body().data.status, 'completed')
      assert.equal(resumeRes.body().data.output, 'APPROVED:ok')
      const trace = resumeRes.body().data.trace as Array<{ durationMs?: number }>
      assert.isAbove(trace.length, 0)
      assert.isNumber(trace[0]?.durationMs)

      const falseRunRes = await client
        .post(`/api/v1/system/ai-workflows/${workflowId}/run`)
        .bearerToken(bearer)
        .json({ input: { status: 'fail' } })
      falseRunRes.assertStatus(200)
      assert.equal(falseRunRes.body().data.status, 'completed')
      assert.equal(falseRunRes.body().data.output, 'BLOCKED:fail')

      // Verify Azhe's run_ai_workflow tool can list and run this enabled workflow
      const azheTool = createRunAiWorkflowTool({
        userId: user.id,
        conversationId: 0,
        agentRunId: 'test-azhe-wf',
      })
      const listToolResult = await azheTool.execute('call-list', {})
      assert.include(
        listToolResult.content[0]?.type === 'text' ? listToolResult.content[0].text : '',
        code
      )
      const listed = (
        listToolResult.details as { items: Array<{ code: string; inputSchema: unknown[] }> }
      ).items.find((item) => item.code === code)
      assert.deepEqual(listed?.inputSchema, [{ key: 'status', type: 'string', label: 'status' }])
      const runToolResult = await azheTool.execute('call-run', {
        code,
        input: { status: 'fail' },
      })
      assert.equal((runToolResult.details as { output?: string }).output, 'BLOCKED:fail')
      // Verify sensitive values are redacted in output and trace
      const redactRunRes = await client
        .post(`/api/v1/system/ai-workflows/${workflowId}/run`)
        .bearerToken(bearer)
        .json({ input: { status: 'Bearer secret-token-123', apiKey: 'sk-super-secret' } })
      redactRunRes.assertStatus(200)
      assert.notInclude(String(redactRunRes.body().data.output ?? ''), 'secret-token-123')
      assert.equal((redactRunRes.body().data.input as Record<string, unknown>).apiKey, '[redacted]')
    } finally {
      const deleteRes = await client
        .delete(`/api/v1/system/ai-workflows/${workflowId}`)
        .bearerToken(bearer)
      deleteRes.assertStatus(200)
    }
  })

  test('snapshot publish/rollback isolation and nested path variables', async ({
    client,
    assert,
  }) => {
    const { user, bearer } = await createSuperAdmin()
    const code = `test-snap-${Date.now()}`

    const createRes = await client
      .post('/api/v1/system/ai-workflows')
      .bearerToken(bearer)
      .json({
        code,
        name: 'Snapshot Isolation Test',
        status: 'enabled',
        graph: {
          nodes: [
            {
              id: 'start-1',
              type: 'start',
              label: '开始',
              position: { x: 0, y: 0 },
              data: {
                inputSchema: [{ key: 'payload', label: '数据', type: 'json', required: true }],
              },
            },
            {
              id: 'end-1',
              type: 'end',
              label: '结束',
              position: { x: 400, y: 0 },
              data: { output: 'V1:{{payload.items[0].name}}' },
            },
          ],
          edges: [{ id: 'e1', source: 'start-1', target: 'end-1' }],
        },
      })
    createRes.assertStatus(201)
    const workflowId = (createRes.body().data as { id: number }).id

    try {
      // Save draft V2 WITHOUT publishing
      const updateRes = await client
        .put(`/api/v1/system/ai-workflows/${workflowId}`)
        .bearerToken(bearer)
        .json({
          graph: {
            nodes: [
              { id: 'start-1', type: 'start', label: '开始', position: { x: 0, y: 0 }, data: {} },
              {
                id: 'end-1',
                type: 'end',
                label: '结束',
                position: { x: 400, y: 0 },
                data: { output: 'V2:{{payload.items[0].name}}' },
              },
            ],
            edges: [{ id: 'e1', source: 'start-1', target: 'end-1' }],
          },
        })
      updateRes.assertStatus(200)
      assert.isTrue(updateRes.body().data.hasUnpublishedChanges)

      // Canvas run executes draft (V2)
      const draftRun = await client
        .post(`/api/v1/system/ai-workflows/${workflowId}/run`)
        .bearerToken(bearer)
        .json({ input: { payload: { items: [{ name: 'Alpha' }] } } })
      draftRun.assertStatus(200)
      assert.equal(draftRun.body().data.output, 'V2:Alpha')

      // Azhe live tool still executes published snapshot (V1)!
      const azheTool = createRunAiWorkflowTool({
        userId: user.id,
        conversationId: 0,
        agentRunId: 'test-snap-azhe',
      })
      const liveV1 = await azheTool.execute('call-v1', {
        code,
        input: { payload: { items: [{ name: 'Alpha' }] } },
      })
      assert.equal((liveV1.details as { output?: string }).output, 'V1:Alpha')

      // Publish snapshot -> becomes v2
      const pubRes = await client
        .post(`/api/v1/system/ai-workflows/${workflowId}/publish`)
        .bearerToken(bearer)
        .json({ note: '上线 V2' })
      pubRes.assertStatus(200)
      assert.equal(pubRes.body().data.publishedVersion, 2)
      assert.isFalse(pubRes.body().data.hasUnpublishedChanges)

      // Azhe live tool now executes V2
      const liveV2 = await azheTool.execute('call-v2', {
        code,
        input: { payload: { items: [{ name: 'Alpha' }] } },
      })
      assert.equal((liveV2.details as { output?: string }).output, 'V2:Alpha')

      // List versions & rollback to v1 and publish
      const versionsRes = await client
        .get(`/api/v1/system/ai-workflows/${workflowId}/versions`)
        .bearerToken(bearer)
      versionsRes.assertStatus(200)
      assert.equal((versionsRes.body().data.items as unknown[]).length, 2)

      const rbRes = await client
        .post(`/api/v1/system/ai-workflows/${workflowId}/rollback`)
        .bearerToken(bearer)
        .json({ version: 1, publish: true })
      rbRes.assertStatus(200)
      assert.equal(rbRes.body().data.publishedVersion, 1)

      const liveRolledBack = await azheTool.execute('call-rb', {
        code,
        input: { payload: { items: [{ name: 'Alpha' }] } },
      })
      assert.equal((liveRolledBack.details as { output?: string }).output, 'V1:Alpha')

      // Pure layout changes (position & viewport) must NOT flag hasUnpublishedChanges
      const layoutOnlyRes = await client
        .put(`/api/v1/system/ai-workflows/${workflowId}`)
        .bearerToken(bearer)
        .json({
          graph: {
            nodes: [
              {
                id: 'start-1',
                type: 'start',
                label: '开始',
                position: { x: 120, y: 80 },
                data: {
                  inputSchema: [{ key: 'payload', label: '数据', type: 'json', required: true }],
                },
              },
              {
                id: 'end-1',
                type: 'end',
                label: '结束',
                position: { x: 640, y: 120 },
                data: { output: 'V1:{{payload.items[0].name}}' },
              },
            ],
            edges: [{ id: 'e1', source: 'start-1', target: 'end-1' }],
            viewport: { x: 42, y: -15, zoom: 1.25 },
          },
        })
      layoutOnlyRes.assertStatus(200)
      assert.isFalse(layoutOnlyRes.body().data.hasUnpublishedChanges)
    } finally {
      await client.delete(`/api/v1/system/ai-workflows/${workflowId}`).bearerToken(bearer)
    }
  })

  test('transform node (JSON/text safe interpolation), checkpointed multi-confirm resume, headless allowConfirm=false, and chat preview', async ({
    client,
    assert,
  }) => {
    const { user, bearer } = await createSuperAdmin()
    const code = `test-transform-cp-${Date.now()}`

    const createRes = await client
      .post('/api/v1/system/ai-workflows')
      .bearerToken(bearer)
      .json({
        code,
        name: 'Transform & Checkpoint Test',
        status: 'enabled',
        graph: {
          nodes: [
            { id: 'start-1', type: 'start', label: '开始', position: { x: 0, y: 0 }, data: {} },
            {
              id: 'tf-1',
              type: 'transform',
              label: '结构化映射',
              position: { x: 300, y: 0 },
              data: {
                outputFormat: 'json',
                outputKey: 'summary',
                template: JSON.stringify({
                  quoted: '{{prompt}}',
                  nested: '{{meta.tag}}',
                  count: '{{meta.count}}',
                }),
              },
            },
            {
              id: 'confirm-1',
              type: 'confirm',
              label: '一审',
              position: { x: 600, y: 0 },
              data: { prompt: '请一审确认标签 {{summary.nested}}（共 {{summary.count}} 条）' },
            },
            {
              id: 'confirm-2',
              type: 'confirm',
              label: '二审',
              position: { x: 900, y: 0 },
              data: { prompt: '请二审确认' },
            },
            {
              id: 'end-1',
              type: 'end',
              label: '结束',
              position: { x: 1200, y: 0 },
              data: { output: '{{summary.quoted}}|{{summary.nested}}|{{note}}' },
            },
          ],
          edges: [
            { id: 'e1', source: 'start-1', target: 'tf-1' },
            { id: 'e2', source: 'tf-1', target: 'confirm-1' },
            { id: 'e3', source: 'confirm-1', target: 'confirm-2' },
            { id: 'e4', source: 'confirm-2', target: 'end-1' },
          ],
        },
      })
    createRes.assertStatus(201)
    const workflowId = (createRes.body().data as { id: number }).id

    try {
      // Input with quotes, newlines, and backslashes must NOT break JSON transform
      const trickyPrompt = 'Line 1 "quoted"\nLine 2 \\backslash'
      const run1Res = await client
        .post(`/api/v1/system/ai-workflows/${workflowId}/run`)
        .bearerToken(bearer)
        .json({ input: { prompt: trickyPrompt, meta: { tag: 'v1', count: 3 } } })
      run1Res.assertStatus(200)
      assert.equal(run1Res.body().data.status, 'waiting_confirmation')
      assert.equal(run1Res.body().data.currentNodeId, 'confirm-1')
      const runId = (run1Res.body().data as { id: number }).id

      // Verify chat confirmation action reads resultPreview from run.state.variables
      // and interpolates confirm.prompt variables
      const prepared = await aiWorkflowActions.resume_ai_workflow_run.prepare({ runId }, user.id)
      assert.include(String(prepared.payload.resultPreview ?? ''), 'Line 1')
      assert.equal(prepared.payload.prompt, '请一审确认标签 v1（共 3 条）')
      assert.equal(prepared.targetId, `${runId}:confirm-1`)

      // Resume confirm-1 -> should advance to confirm-2 WITHOUT re-running start-1 or tf-1
      const resume1Res = await client
        .post(`/api/v1/system/ai-workflows/runs/${runId}/resume`)
        .bearerToken(bearer)
        .json({ approved: true, overrideVariables: { note: 'FIRST_OK' } })
      resume1Res.assertStatus(200)
      assert.equal(resume1Res.body().data.status, 'waiting_confirmation')
      assert.equal(resume1Res.body().data.currentNodeId, 'confirm-2')

      // Resume confirm-2 -> completes workflow
      const resume2Res = await client
        .post(`/api/v1/system/ai-workflows/runs/${runId}/resume`)
        .bearerToken(bearer)
        .json({ approved: true, comment: 'FINAL_OK' })
      resume2Res.assertStatus(200)
      assert.equal(resume2Res.body().data.status, 'completed')
      assert.equal(resume2Res.body().data.output, `${trickyPrompt}|v1|FIRST_OK`)

      // Upstream transform node must have executed exactly once across checkpointed resumes
      const traces = resume2Res.body().data.trace as Array<{ nodeId: string; status: string }>
      const tfRuns = traces.filter((t) => t.nodeId === 'tf-1')
      assert.equal(tfRuns.length, 1)

      // Headless automation mode (allowConfirm: false) must fail explicitly at confirm node
      const wfModel = await AiWorkflow.findOrFail(workflowId)
      const headlessRun = await startWorkflowRun(
        wfModel,
        user.id,
        { prompt: 'scheduled', meta: { tag: 'cron', count: 1 } },
        { usePublished: true, allowConfirm: false }
      )
      assert.equal(headlessRun.status, 'failed')
      assert.include(headlessRun.error ?? '', '不支持人工确认节点')
    } finally {
      await client.delete(`/api/v1/system/ai-workflows/${workflowId}`).bearerToken(bearer)
    }
  })
})
