import { z } from 'zod'

import type { AgentTool } from '#ai/agent'
import { ensureAiAgentPermission } from '#ai/core/ai_agent_authorization'
import { proposeAiAgentAction } from '#ai/core/ai_agent_confirmation'
import type { AiAgentToolContext } from '#ai/core/ai_agent_tool_context'
import { createAiAgentTool } from '#ai/registry/ai_agent_tool_helpers'
import AiWorkflow from '#models/ai_workflow'
import { startWorkflowRun } from '#services/ai_workflow_runner_service'

const runAiWorkflowSchema = z.object({
  code: z
    .string()
    .optional()
    .describe('已发布工作流的唯一编码（省略时列出流程及开始节点入参 Schema）'),
  input: z
    .record(z.unknown())
    .optional()
    .describe('按所选工作流返回的 inputSchema 传入开始节点参数；字段名和值原样传递。'),
})

export function createRunAiWorkflowTool(context: AiAgentToolContext): AgentTool {
  return createAiAgentTool(
    async (args) => {
      await ensureAiAgentPermission(context.userId, 'ai-workflows:run')

      if (!args.code?.trim()) {
        const workflows = await AiWorkflow.query()
          .where('status', 'enabled')
          .whereNull('deleted_at')
          .orderBy('updated_at', 'desc')
          .limit(20)

        const list = workflows.map((wf) => ({
          id: wf.id,
          code: wf.code,
          name: wf.name,
          description: wf.description,
          inputSchema:
            (wf.publishedGraph ?? wf.graph)?.nodes?.find((node) => node.type === 'start')?.data
              ?.inputSchema ?? [],
        }))

        return { items: list }
      }

      const workflow = await AiWorkflow.query()
        .where('code', args.code.trim())
        .where('status', 'enabled')
        .whereNull('deleted_at')
        .first()

      if (!workflow) {
        return {
          kind: 'action_error',
          code: 'failed',
          message: `未找到已发布的工作流「${args.code.trim()}」。`,
        }
      }

      const run = await startWorkflowRun(workflow, context.userId, args.input ?? {}, {
        usePublished: true,
      })
      if (run.status === 'waiting_confirmation' && context.conversationId > 0) {
        const confirmation = await proposeAiAgentAction({
          action: 'resume_ai_workflow_run',
          actionInput: { runId: run.id },
          conversationId: context.conversationId,
          userId: context.userId,
          agentRunId: context.agentRunId,
        })
        return {
          kind: 'confirmation_required',
          runId: run.id,
          workflowId: workflow.id,
          status: run.status,
          confirmation,
        }
      }

      return {
        runId: run.id,
        workflowId: workflow.id,
        status: run.status,
        output: run.output,
        error: run.error,
      }
    },
    {
      name: 'run_ai_workflow',
      description:
        '运行已发布的可视化工作流。请直接根据系统提示中 <available-workflows> 的编码与 inputSchema 传入 code 和 input；仅在未提供可用列表时才省略 code 查询。input 字段原样传递给开始节点。',
      schema: runAiWorkflowSchema,
    }
  )
}
