import { Bouncer } from '@adonisjs/bouncer'

import { access } from '#abilities/main'
import type { AgentTool } from '#ai/agent'
import { proposeAiAgentAction } from '#ai/core/ai_agent_confirmation'
import type { AiAgentToolContext } from '#ai/core/ai_agent_tool_context'
import AiWorkflow from '#models/ai_workflow'
import User from '#models/user'
import { startWorkflowRun } from '#services/ai_workflow_runner_service'

export function createRunAiWorkflowTool(context: AiAgentToolContext): AgentTool {
  return {
    name: 'run_ai_workflow',
    label: '运行可视化工作流',
    description:
      '运行已发布的可视化工作流。可传入工作流编码 code 和可选输入对象 input；若不传 code 则列出当前所有已发布工作流供选择。',
    parameters: {
      type: 'object',
      properties: {
        code: {
          type: 'string',
          description: '已发布工作流的唯一编码（可选；省略时返回已发布工作流列表）',
        },
        input: {
          type: 'object',
          description:
            '传给工作流开始节点的 JSON 输入参数。请务必将用户的原始请求或问题放入 input.prompt 字段。',
          properties: {
            prompt: {
              type: 'string',
              description: '用户的原始问题或待处理文本，将注入为工作流内的 {{prompt}} 变量',
            },
          },
          additionalProperties: true,
        },
      },
      additionalProperties: false,
    },
    async execute(_toolCallId, rawArgs) {
      const user = await User.find(context.userId)
      if (!user) {
        return {
          content: [{ type: 'text', text: '无法识别当前用户，无法执行工作流。' }],
          details: { error: 'unauthenticated' },
        }
      }

      const bouncer = new Bouncer(() => user, { access })
      const allowed = await bouncer.allows('access', 'ai-workflows:run')
      if (!allowed) {
        return {
          content: [{ type: 'text', text: '当前用户缺少 ai-workflows:run 权限，无法运行工作流。' }],
          details: { error: 'forbidden' },
        }
      }

      const args = (rawArgs && typeof rawArgs === 'object' ? rawArgs : {}) as {
        code?: string
        input?: Record<string, unknown>
        prompt?: string
      }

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
        }))

        return {
          content: [
            {
              type: 'text',
              text: list.length
                ? `当前可用已发布工作流：\n${list.map((w) => `- ${w.name} (${w.code})${w.description ? `：${w.description}` : ''}`).join('\n')}`
                : '当前没有已发布的可视化工作流。',
            },
          ],
          details: { items: list },
        }
      }

      const workflow = await AiWorkflow.query()
        .where('code', args.code.trim())
        .where('status', 'enabled')
        .whereNull('deleted_at')
        .first()

      if (!workflow) {
        return {
          content: [{ type: 'text', text: `未找到已发布的工作流「${args.code.trim()}」。` }],
          details: { error: 'not_found' },
        }
      }

      const normalizedInput: Record<string, unknown> = { ...(args.input ?? {}) }
      if (typeof normalizedInput.prompt !== 'string' || !normalizedInput.prompt.trim()) {
        const fallbackPrompt = [
          args.prompt,
          normalizedInput.query,
          normalizedInput.question,
          normalizedInput.text,
          normalizedInput.message,
          normalizedInput.content,
          normalizedInput.topic,
        ].find((v): v is string => typeof v === 'string' && v.trim().length > 0)
        if (fallbackPrompt) {
          normalizedInput.prompt = fallbackPrompt.trim()
        }
      }

      const run = await startWorkflowRun(workflow, user.id, normalizedInput, {
        usePublished: true,
      })
      if (run.status === 'waiting_confirmation' && context.conversationId > 0) {
        const confirmation = await proposeAiAgentAction({
          action: 'resume_ai_workflow_run',
          actionInput: { runId: run.id },
          conversationId: context.conversationId,
          userId: user.id,
          agentRunId: context.agentRunId,
        })
        return {
          content: [
            {
              type: 'text',
              text: `工作流「${workflow.name}」执行至人工确认节点并已生成确认卡片，请在下方确认后继续执行。`,
            },
          ],
          details: {
            kind: 'confirmation_required',
            runId: run.id,
            workflowId: workflow.id,
            status: run.status,
            confirmation,
          },
          terminate: true,
        }
      }

      const text =
        run.status === 'waiting_confirmation'
          ? `工作流「${workflow.name}」已挂起，等待人工确认（运行 ID：${run.id}）。`
          : run.status === 'failed'
            ? `工作流「${workflow.name}」执行失败：${run.error ?? '未知错误'}`
            : `工作流「${workflow.name}」执行完成：${run.output ?? '无输出'}`

      return {
        content: [{ type: 'text', text }],
        details: {
          runId: run.id,
          workflowId: workflow.id,
          status: run.status,
          output: run.output,
          error: run.error,
        },
      }
    },
  }
}
