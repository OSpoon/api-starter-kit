import type { AiAgentActionImplementation } from '#ai/core/ai_agent_action_contracts'
import { defineAiAgentAction, getAiAgentActor } from '#ai/core/ai_agent_action_helpers'
import AiWorkflow from '#models/ai_workflow'
import AiWorkflowRun from '#models/ai_workflow_run'
import { interpolateTemplate } from '#services/ai_workflow_expressions'

function parseRunId(input: Record<string, unknown>): number {
  const value = Number(input.runId)
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new Error('工作流运行 ID 无效')
  }
  return value
}

function extractRunVariables(state: unknown): Record<string, unknown> {
  if (!state || typeof state !== 'object') return {}
  const record = state as Record<string, unknown>
  if (
    record.variables &&
    typeof record.variables === 'object' &&
    !Array.isArray(record.variables)
  ) {
    return record.variables as Record<string, unknown>
  }
  return {}
}

function formatVariablePreview(value: unknown): string {
  if (typeof value === 'string') return value.trim()
  if (value === null || value === undefined) return ''
  try {
    return JSON.stringify(value)
  } catch {
    return String(value)
  }
}

const resumeAiWorkflowRunAction: AiAgentActionImplementation = {
  permission: 'ai-workflows:run',
  async prepare(input, actorId) {
    const runId = parseRunId(input)
    const run = await AiWorkflowRun.query().where('id', runId).where('user_id', actorId).first()
    if (!run || run.status !== 'waiting_confirmation' || !run.workflowId) {
      throw new Error('该工作流运行不处于等待确认状态')
    }
    const workflow = await AiWorkflow.query()
      .where('id', run.workflowId)
      .whereNull('deleted_at')
      .first()
    if (!workflow || workflow.status !== 'enabled') {
      throw new Error('关联工作流不存在或已停用')
    }

    const { resolveWorkflowRunGraph } = await import('#services/ai_workflow_runner_service')
    const runtimeGraph = await resolveWorkflowRunGraph(workflow, run)
    const suspendedNode = runtimeGraph.nodes.find((n) => n.id === run.currentNodeId)
    const runVars = extractRunVariables(run.state)
    const mergedVars: Record<string, unknown> = {
      ...(run.input ?? {}),
      ...runVars,
    }
    const rawConfirmPrompt =
      (typeof suspendedNode?.data?.prompt === 'string' && suspendedNode.data.prompt.trim()) ||
      '请确认是否继续执行下游节点'
    const confirmPrompt =
      interpolateTemplate(rawConfirmPrompt, mergedVars) || '请确认是否继续执行下游节点'
    const rawPreview =
      formatVariablePreview(runVars.summary) || formatVariablePreview(runVars.lastOutput)
    const resultPreview = rawPreview.length > 240 ? `${rawPreview.slice(0, 240)}...` : rawPreview

    return {
      targetType: 'ai_workflow_run',
      targetId: `${run.id}:${run.currentNodeId ?? 'confirm'}`,
      targetSummary: {
        name: workflow.name,
        code: workflow.code,
        nodeId: run.currentNodeId,
        prompt: confirmPrompt,
      },
      payload: {
        runId: run.id,
        workflowId: workflow.id,
        workflowName: workflow.name,
        nodeId: run.currentNodeId,
        prompt: confirmPrompt,
        ...(resultPreview ? { resultPreview } : {}),
      },
    }
  },
  async execute({ confirmation, ctx }) {
    const actor = getAiAgentActor(ctx)
    const runId = parseRunId(confirmation.payload)
    const run = await AiWorkflowRun.query().where('id', runId).where('user_id', actor.id).first()
    if (!run || run.status !== 'waiting_confirmation' || !run.workflowId) {
      throw new Error('该工作流运行已处理或不再处于等待确认状态')
    }
    const workflow = await AiWorkflow.query()
      .where('id', run.workflowId)
      .whereNull('deleted_at')
      .first()
    if (!workflow || workflow.status !== 'enabled') {
      throw new Error('关联工作流不存在或已停用')
    }

    const { resumeWorkflowRun } = await import('#services/ai_workflow_runner_service')
    const updated = await resumeWorkflowRun(workflow, run, true)
    if (updated.status === 'failed') {
      throw new Error(updated.error ?? '工作流恢复执行失败')
    }

    if (updated.status === 'waiting_confirmation') {
      const { attachAgentRunConfirmations, proposeAiAgentAction } =
        await import('#ai/core/ai_agent_confirmation')
      const nextAgentRunId = `${confirmation.agentRunId}:step:${updated.currentNodeId ?? Date.now()}`
      const nextConfirmation = await proposeAiAgentAction({
        action: 'resume_ai_workflow_run',
        actionInput: { runId: updated.id },
        conversationId: confirmation.conversationId,
        userId: actor.id,
        agentRunId: nextAgentRunId,
      })
      if (confirmation.assistantMessageId) {
        await attachAgentRunConfirmations({
          conversationId: confirmation.conversationId,
          userId: actor.id,
          agentRunId: nextAgentRunId,
          assistantMessageId: confirmation.assistantMessageId,
        })
      }
      return {
        workflowId: workflow.id,
        workflowName: workflow.name,
        runId: updated.id,
        status: updated.status,
        nextConfirmation,
        agentToolResult: `工作流「${workflow.name}」已推进至下一处人工确认节点，请在确认卡片中继续审批。`,
      }
    }

    const outputText = updated.output?.trim() ?? ''
    const runVars = extractRunVariables(updated.state)
    const summaryText = formatVariablePreview(runVars.summary)
    const agentToolResult = [
      `工作流「${workflow.name}」已确认并执行完成。`,
      outputText ? `最终输出：\n${outputText}` : '',
      summaryText && summaryText !== outputText ? `阶段摘要：\n${summaryText}` : '',
    ]
      .filter(Boolean)
      .join('\n\n')

    return {
      workflowId: workflow.id,
      workflowName: workflow.name,
      runId: updated.id,
      status: updated.status,
      output: outputText,
      agentToolResult,
    }
  },
}

export const aiWorkflowActions = {
  resume_ai_workflow_run: defineAiAgentAction(resumeAiWorkflowRunAction, {
    impact: 'standard',
    summarize: (payload) => {
      const items = [
        {
          field: '工作流',
          value: typeof payload.workflowName === 'string' ? payload.workflowName : '工作流',
        },
        {
          field: '确认说明',
          value: typeof payload.prompt === 'string' ? payload.prompt : '确认继续执行',
        },
      ]
      if (typeof payload.resultPreview === 'string' && payload.resultPreview.trim()) {
        items.push({
          field: '当前结果预览',
          value: payload.resultPreview,
        })
      }
      return items
    },
  }),
}
