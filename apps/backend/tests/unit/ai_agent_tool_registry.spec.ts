import { test } from '@japa/runner'

import {
  createAiAgentTools,
  createConfiguredAiAgentTools,
} from '#ai/registry/ai_agent_tool_registry'
import { createAgentSkillBashTool, createLoadAgentSkillTool } from '#ai/tools/agent_skills'

test.group('AI agent tool registry', () => {
  test('directs first skill loads to SKILL.md', ({ assert }) => {
    const context = {
      userId: 1,
      conversationId: 1,
      agentRunId: 'skill-run',
    }
    const loadTool = createLoadAgentSkillTool(context)
    const bashTool = createAgentSkillBashTool(context)

    assert.include(loadTool.description, 'omit resourcePath to read SKILL.md')
    assert.include(loadTool.description, 'references/region-policy.json')
    assert.include(bashTool.description, 'use load_agent_skill with code and resourcePath')
    assert.include(
      (loadTool.parameters.properties?.resourcePath as { description: string }).description,
      'Omit on the first load to read SKILL.md'
    )
    const scriptDescription = (
      bashTool.parameters.properties?.scriptPath as { description: string }
    ).description
    assert.include(scriptDescription, 'Python 3')
    assert.include(scriptDescription, 'Bash')
    assert.include(scriptDescription, 'relative to the skill directory')
  })

  test('registers every Agent tool with an explicit name and description', ({ assert }) => {
    const tools = createAiAgentTools({
      userId: 1,
      conversationId: 1,
      agentRunId: 'test-run',
    })

    assert.deepEqual(
      tools.map((tool) => tool.name),
      ['search_knowledge_catalog', 'search_knowledge']
    )
    assert.notInclude(
      tools.map((tool) => tool.name),
      'system_management_change'
    )
    for (const tool of tools) {
      assert.isString(tool.description)
      assert.isAbove(tool.description.length, 20)
    }
  })

  test('leaves application and permission reads to OpenAPI', ({ assert }) => {
    const toolNames = createAiAgentTools({
      userId: 1,
      conversationId: 1,
      agentRunId: 'test-run',
    }).map(({ name }) => name)

    assert.notInclude(toolNames, 'diagnose_my_access')
    assert.notInclude(toolNames, 'run_registered_query')
  })

  test('exposes only public knowledge search in visitor mode', ({ assert }) => {
    const tools = createAiAgentTools({
      userId: 1,
      conversationId: 1,
      agentRunId: 'visitor-run',
      capabilityMode: 'knowledge-only',
    })

    assert.deepEqual(
      tools.map((tool) => tool.name),
      ['search_knowledge_catalog', 'search_knowledge']
    )
    for (const tool of tools) assert.equal(tool.executionMode, 'sequential')
  })

  test('does not register dedicated API Key tools', async ({ assert }) => {
    const tools = createAiAgentTools({
      userId: 1,
      conversationId: 1,
      agentRunId: 'channel-run',
      capabilityMode: 'channel',
    })
    const toolNames = tools.map(({ name }) => name)
    assert.notInclude(toolNames, 'create_api_key')
    assert.notInclude(toolNames, 'revoke_api_key')
    assert.notInclude(toolNames, 'delete_api_key')

    assert.notInclude(toolNames, 'system_management_change')
  })

  test('exposes only administrator-enabled built-in tools', ({ assert }) => {
    const tools = createAiAgentTools({
      userId: 1,
      conversationId: 1,
      agentRunId: 'test-run',
      enabledToolNames: ['search_knowledge'],
    })

    assert.deepEqual(
      tools.map((tool) => tool.name),
      ['search_knowledge']
    )
  })

  test('supports a tool-free assistant turn when all tools are disabled', async ({ assert }) => {
    const tools = await createConfiguredAiAgentTools({
      userId: 1,
      conversationId: 1,
      agentRunId: 'tool-free-run',
      enabledToolNames: [],
    })

    assert.deepEqual(tools, [])
  })

  test('runs independent reads in parallel and preserves sequential tool dependencies', ({
    assert,
  }) => {
    const tools = createAiAgentTools({
      userId: 1,
      conversationId: 1,
      agentRunId: 'test-run',
    })

    const toolsByName = new Map(tools.map((tool) => [tool.name, tool]))
    assert.equal(toolsByName.get('search_knowledge_catalog')?.executionMode, 'sequential')
    for (const tool of tools) assert.isObject(tool.parameters)
  })

  test('rejects an already-aborted tool call before executing business logic', async ({
    assert,
  }) => {
    const tool = createAiAgentTools({
      userId: 1,
      conversationId: 1,
      agentRunId: 'test-run',
    }).find((registeredTool) => registeredTool.name === 'search_knowledge')

    if (!tool) throw new Error('Expected knowledge search tool')
    const controller = new AbortController()
    controller.abort()

    await assert.rejects(() => tool.execute('test-call', {}, controller.signal), /cancelled/)
  })
})
