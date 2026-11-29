import { test } from '@japa/runner'

import type { AiAgentTaskPlanStep } from '#ai/core/ai_agent_tool_context'
import { createAiAgentToolSupport } from '#ai/registry/ai_agent_tool_helpers'
import { createAiAgentTaskPlanTool } from '#ai/tools/update_task_plan'

test.group('AI agent task plan tool', () => {
  test('publishes labeled steps as plan metadata', async ({ assert }) => {
    let updatedSteps: AiAgentTaskPlanStep[] | undefined
    const context = {
      userId: 1,
      conversationId: 1,
      agentRunId: 'plan-run',
      onTaskPlanUpdate: (steps: AiAgentTaskPlanStep[]) => {
        updatedSteps = steps
      },
    }
    const tool = createAiAgentTaskPlanTool(context, createAiAgentToolSupport(context))
    const steps = [
      { label: 'Read the source', state: 'done' as const },
      { label: 'Verify the behavior', state: 'running' as const },
      ...Array.from({ length: 7 }, (_, index) => ({
        label: `Additional step ${index + 1}`,
        state: 'pending' as const,
      })),
    ]
    const result = await tool.execute('plan-call', { steps })

    assert.equal(tool.name, 'update_task_plan')
    assert.deepEqual(updatedSteps, [
      ...steps.map((step, index) => ({ key: `task_step_${index + 1}`, ...step })),
    ])
    assert.deepEqual(result.details, { kind: 'task_plan_updated', steps: updatedSteps })
  })
})
