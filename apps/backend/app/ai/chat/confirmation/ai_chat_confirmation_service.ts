import type { HttpContext } from '@adonisjs/core/http'
import logger from '@adonisjs/core/services/logger'
import { canAutoApprove } from '@api-starter-kit/ai-chat-contract/approval'
import { DateTime } from 'luxon'

import { upsertAgentToolResult } from '#ai/agent'
import { writeAiChatSse } from '#ai/chat/ai_chat_sse_adapter'
import {
  shouldDeferConfirmationReply,
  summarizeConfirmedToolResult,
} from '#ai/chat/confirmed_tool_result_summary'
import {
  AiAgentConfirmationError,
  cancelAiAgentAction as cancelAiAgentActionCore,
  confirmAiAgentAction as executeAiAgentAction,
  findPendingConfirmationTool,
  getAiAgentActionResultMessage,
  hasConfirmedToolAction,
  listCancelledToolConfirmations,
  listConversationConfirmations,
} from '#ai/core/ai_agent_confirmation'
import { sanitizeAiAgentToolErrorMessage } from '#ai/core/ai_agent_tool_errors'
import AiAgentConfirmation from '#models/ai_agent_confirmation'
import AiChatConversation from '#models/ai_chat_conversation'
import AiChatMessage from '#models/ai_chat_message'
import AiWorkflow from '#models/ai_workflow'
import AiWorkflowRun from '#models/ai_workflow_run'
import { resumeWorkflowRun } from '#services/ai_workflow_runner_service'
import {
  serializeAiChatConversation,
  serializeAiChatMessage,
} from '#transformers/ai_chat_transformer'

function getCredentialDisclosure(result: Record<string, unknown> | undefined) {
  const value = result?.credential
  if (!value || typeof value !== 'object') return null
  const credential = value as Record<string, unknown>
  if (
    (credential.kind !== 'api_key' && credential.kind !== 'password') ||
    typeof credential.value !== 'string' ||
    typeof credential.label !== 'string'
  ) {
    return null
  }
  return {
    kind: credential.kind,
    value: credential.value,
    label: credential.label,
  }
}

export async function executeAiChatConfirmationAndCreateMessage(input: {
  ctx: HttpContext
  conversation: AiChatConversation
  confirmationId: number
  userId: number
  autoApprove?: boolean
  timeZone?: string
  signal?: AbortSignal
  response?: HttpContext['response']
}) {
  const {
    ctx,
    conversation,
    confirmationId,
    userId,
    timeZone,
    signal,
    response,
    autoApprove = false,
  } = input
  const confirmationRecord = await AiAgentConfirmation.query()
    .where('id', confirmationId)
    .where('conversation_id', conversation.id)
    .where('requested_by_user_id', userId)
    .first()
  if (!confirmationRecord) {
    throw new AiAgentConfirmationError('受控操作确认不存在', 404)
  }
  if (autoApprove) {
    if (!canAutoApprove(confirmationRecord)) {
      throw new AiAgentConfirmationError('此操作需要手动批准', 403)
    }
    const currentConversation = await AiChatConversation.query()
      .where('id', conversation.id)
      .where('user_id', userId)
      .first()
    if (
      currentConversation?.approvalMode !== 'session_auto' ||
      !currentConversation.sessionAutoApprovalGrantedAt
    ) {
      throw new AiAgentConfirmationError('此会话尚未获得自动批准授权', 403)
    }
  }
  if (!confirmationRecord.assistantMessageId) {
    throw new AiAgentConfirmationError('找不到对应的助手消息', 409)
  }
  let assistantMessage = await AiChatMessage.query()
    .where('id', confirmationRecord.assistantMessageId)
    .where('conversation_id', conversation.id)
    .where('role', 'assistant')
    .first()
  if (!assistantMessage) {
    throw new AiAgentConfirmationError('找不到对应的助手消息', 409)
  }
  const pendingTool = findPendingConfirmationTool(
    assistantMessage.runtimeDetails,
    confirmationId,
    confirmationRecord.action
  )
  const callId = pendingTool?.kind === 'tool' ? pendingTool.callId : undefined
  const isWorkflowAction = confirmationRecord.action === 'resume_ai_workflow_run'
  const isToolAction =
    confirmationRecord.action === 'call_builtin_tool' ||
    confirmationRecord.action === 'call_mcp_tool' ||
    isWorkflowAction
  const executionName =
    isToolAction || pendingTool?.kind !== 'tool' ? 'confirmation_execution' : pendingTool.name
  const executionDetail = {
    ...(pendingTool?.kind === 'tool' ? pendingTool.detail : {}),
    confirmationId,
    ...(pendingTool?.kind === 'tool' && typeof pendingTool.detail?.toolName === 'string'
      ? { toolName: pendingTool.detail.toolName }
      : isToolAction && typeof confirmationRecord.targetSummary?.toolName === 'string'
        ? { toolName: confirmationRecord.targetSummary.toolName }
        : isToolAction && typeof confirmationRecord.targetSummary?.name === 'string'
          ? { toolName: confirmationRecord.targetSummary.name }
          : {}),
  }
  const displayName = pendingTool?.kind === 'tool' ? pendingTool.displayName : undefined
  const activityCallId = callId ?? `confirmation-${confirmationId}`
  const actionStartedAt = Date.now()
  if (response) {
    writeAiChatSse(response, 'agent_status', {
      name: executionName,
      state: 'running',
      callId: activityCallId,
      ...(displayName ? { displayName } : {}),
      startedAt: actionStartedAt,
      phase: 'executing_confirmation',
      detail: executionDetail,
    })
  }
  let confirmation: Awaited<ReturnType<typeof executeAiAgentAction>>
  try {
    confirmation = await executeAiAgentAction(ctx, {
      confirmationId,
      conversationId: conversation.id,
      userId,
      signal,
    })
  } catch (error) {
    if (response) {
      const errorMessage = sanitizeAiAgentToolErrorMessage(
        error instanceof Error ? error.message : undefined
      )
      writeAiChatSse(response, 'agent_status', {
        name: executionName,
        state: 'error',
        callId: activityCallId,
        ...(displayName ? { displayName } : {}),
        startedAt: actionStartedAt,
        durationMs: Date.now() - actionStartedAt,
        phase: 'failed',
        detail: executionDetail,
        ...(errorMessage ? { message: errorMessage } : {}),
      })
    }
    throw error
  }
  if (!autoApprove && canAutoApprove(confirmationRecord) && confirmation.status === 'confirmed') {
    const grantedAt = DateTime.now()
    const updated = await AiChatConversation.query()
      .where('id', conversation.id)
      .where('user_id', userId)
      .where('approval_mode', 'session_auto')
      .whereNull('session_auto_approval_granted_at')
      .update({ sessionAutoApprovalGrantedAt: grantedAt })
    if (updated[0] === 1) conversation.sessionAutoApprovalGrantedAt = grantedAt
  }
  assistantMessage = await AiChatMessage.findOrFail(assistantMessage.id)
  const actionResult =
    confirmation.result && typeof confirmation.result === 'object' ? confirmation.result : undefined
  const toolExecutionError =
    isToolAction && typeof actionResult?.toolExecutionError === 'string'
      ? actionResult.toolExecutionError
      : undefined
  const toolName = actionResult?.agentToolName ?? actionResult?.mcpToolName
  const completedDetail = {
    ...executionDetail,
    ...(typeof toolName === 'string' ? { toolName } : {}),
  }
  const completedTool = assistantMessage.runtimeDetails.find(
    (item) => item.kind === 'tool' && item.callId === activityCallId
  )
  if (completedTool?.kind === 'tool') {
    completedTool.state = toolExecutionError ? 'error' : 'done'
    completedTool.phase = toolExecutionError ? 'failed' : 'confirmed'
    completedTool.durationMs = Date.now() - actionStartedAt
    if (toolExecutionError) completedTool.message = toolExecutionError
    if (displayName) completedTool.displayName = displayName
    await assistantMessage.save()
  }

  const completedPlan = assistantMessage.runtimeDetails.find(
    (item) => item.kind === 'plan' && (item.planType ?? 'confirmation') === 'confirmation'
  )
  if (response && completedPlan?.kind === 'plan') {
    writeAiChatSse(response, 'agent_plan', {
      ...(completedPlan.turn === undefined ? {} : { turn: completedPlan.turn }),
      planType: completedPlan.planType ?? 'confirmation',
      steps: completedPlan.steps,
    })
  }

  if (response) {
    writeAiChatSse(response, 'agent_status', {
      name: executionName,
      state: toolExecutionError ? 'error' : 'done',
      callId: activityCallId,
      ...(displayName ? { displayName } : {}),
      startedAt: actionStartedAt,
      durationMs: Date.now() - actionStartedAt,
      phase: toolExecutionError ? 'failed' : 'confirmed',
      detail: completedDetail,
      ...(toolExecutionError ? { message: toolExecutionError } : {}),
    })
  }

  const credential = getCredentialDisclosure(actionResult)
  if (response && credential) writeAiChatSse(response, 'credential_disclosure', { credential })

  if (isToolAction) {
    const resultText =
      toolExecutionError ??
      (typeof actionResult?.agentToolResult === 'string'
        ? actionResult.agentToolResult
        : typeof actionResult?.mcpToolResult === 'string'
          ? actionResult.mcpToolResult
          : 'Tool completed without a text result.')
    assistantMessage.agentContext = upsertAgentToolResult(assistantMessage.agentContext, {
      assistantMessageId: assistantMessage.id,
      toolCallId: activityCallId,
      toolName:
        pendingTool?.kind === 'tool'
          ? pendingTool.name
          : typeof actionResult?.mcpToolName === 'string'
            ? actionResult.mcpToolName
            : executionName,
      text: resultText,
      isError: Boolean(toolExecutionError),
    })
    await assistantMessage.save()

    const pendingConfirmations = await listConversationConfirmations(conversation.id, userId)
    const messageConfirmations = pendingConfirmations.filter(
      (item) => item.messageId === assistantMessage.id
    )
    if (shouldDeferConfirmationReply(pendingConfirmations, assistantMessage.id)) {
      if (response) {
        writeAiChatSse(response, 'done', {
          conversation: serializeAiChatConversation(conversation),
          message: serializeAiChatMessage(assistantMessage),
          confirmations: messageConfirmations,
        })
      }
      return {
        confirmation,
        actionResult,
        message: assistantMessage,
        isToolAction,
        reply: '',
        pendingConfirmations: messageConfirmations,
      }
    }

    const cancelledConfirmations = await listCancelledToolConfirmations({
      assistantMessageId: assistantMessage.id,
      conversationId: conversation.id,
      userId,
    })
    const summary = await summarizeConfirmedToolResult({
      ctx,
      conversation,
      assistantMessage,
      userId,
      timeZone,
      result: actionResult,
      response,
      continueWithConfiguredTools: !isWorkflowAction && cancelledConfirmations.length === 0,
      confirmationBatchResolved: true,
      signal,
      resolutions: cancelledConfirmations.map((item) => ({
        action: item.action,
        targetSummary: item.targetSummary ?? undefined,
      })),
    })
    const remainingConfirmations = await listConversationConfirmations(conversation.id, userId)
    return {
      confirmation,
      actionResult,
      message: summary.message,
      isToolAction,
      reply: summary.reply,
      pendingConfirmations: remainingConfirmations.filter(
        (item) => item.messageId === assistantMessage.id
      ),
    }
  }

  const content = await getAiAgentActionResultMessage({
    confirmationId,
    conversationId: conversation.id,
    userId,
    result: actionResult,
  })
  const delta = `${assistantMessage.content.trim() ? '\n\n' : ''}${content}`
  assistantMessage.content += delta
  await assistantMessage.save()
  if (response) writeAiChatSse(response, 'delta', { content: delta })
  if (response) {
    writeAiChatSse(response, 'done', {
      conversation: serializeAiChatConversation(conversation),
      message: serializeAiChatMessage(assistantMessage),
      confirmations: [],
    })
  }
  return {
    confirmation,
    actionResult,
    message: assistantMessage,
    isToolAction,
    reply: content,
    pendingConfirmations: [],
  }
}

export async function cancelAiChatConfirmationAndUpdateMessage(input: {
  ctx: HttpContext
  conversation: AiChatConversation
  confirmationId: number
  userId: number
  timeZone?: string
  source: 'api' | 'channel'
  response?: HttpContext['response']
}) {
  const { ctx, conversation, confirmationId, userId, timeZone, source, response } = input
  const proposal = await AiAgentConfirmation.query()
    .where('id', confirmationId)
    .where('conversation_id', conversation.id)
    .where('requested_by_user_id', userId)
    .first()
  if (!proposal) throw new AiAgentConfirmationError('确认请求不存在', 404)

  const message = proposal.assistantMessageId
    ? await AiChatMessage.query()
        .where('id', proposal.assistantMessageId)
        .where('conversation_id', conversation.id)
        .where('role', 'assistant')
        .first()
    : null
  const isWorkflowAction = proposal.action === 'resume_ai_workflow_run'
  const isToolAction =
    proposal.action === 'call_builtin_tool' ||
    proposal.action === 'call_mcp_tool' ||
    isWorkflowAction
  const pendingTool =
    isToolAction && message
      ? findPendingConfirmationTool(message.runtimeDetails, confirmationId, proposal.action)
      : undefined
  const confirmation = await cancelAiAgentActionCore(ctx, {
    confirmationId,
    conversationId: conversation.id,
    userId,
    source,
  })
  if (isWorkflowAction) {
    const runId = Number(proposal.payload?.runId)
    if (Number.isSafeInteger(runId) && runId > 0) {
      try {
        const run = await AiWorkflowRun.query()
          .where('id', runId)
          .where('user_id', userId)
          .where('status', 'waiting_confirmation')
          .first()
        const workflow = run?.workflowId ? await AiWorkflow.find(run.workflowId) : null
        if (run && workflow) {
          await resumeWorkflowRun(workflow, run, false)
        }
      } catch (error) {
        logger.warn(
          { err: error, confirmationId, runId },
          'Failed to reject cancelled workflow run'
        )
      }
    }
  }
  const pendingConfirmations = await listConversationConfirmations(conversation.id, userId)
  if (!isToolAction || !message) {
    return {
      confirmation,
      message,
      pendingConfirmations,
      reply: '操作已取消。',
      replyDelta: '',
      summaryStreamed: false,
    }
  }

  const assistantMessage = await AiChatMessage.findOrFail(message.id)
  assistantMessage.agentContext = upsertAgentToolResult(assistantMessage.agentContext, {
    assistantMessageId: assistantMessage.id,
    toolCallId:
      (pendingTool?.kind === 'tool' ? pendingTool.callId : undefined) ??
      `confirmation-${confirmationId}`,
    toolName:
      (pendingTool?.kind === 'tool' ? pendingTool.name : undefined) ??
      (typeof proposal.targetSummary?.toolName === 'string'
        ? proposal.targetSummary.toolName
        : proposal.action),
    text: 'The user cancelled this proposed operation; it was not executed.',
    isError: true,
  })
  await assistantMessage.save()

  if (shouldDeferConfirmationReply(pendingConfirmations, assistantMessage.id)) {
    return {
      confirmation,
      message: assistantMessage,
      pendingConfirmations,
      reply: '操作已取消；这组确认仍有待处理项。',
      replyDelta: '',
      summaryStreamed: false,
    }
  }

  const summaryInput = {
    assistantMessageId: assistantMessage.id,
    conversationId: conversation.id,
    userId,
  }
  if (await hasConfirmedToolAction(summaryInput)) {
    const cancelledConfirmations = await listCancelledToolConfirmations(summaryInput)
    try {
      const summary = await summarizeConfirmedToolResult({
        ctx,
        conversation,
        assistantMessage,
        userId,
        timeZone,
        response,
        continueWithConfiguredTools: false,
        confirmationBatchResolved: true,
        resolutions: cancelledConfirmations.map((item) => ({
          action: item.action,
          targetSummary: item.targetSummary ?? undefined,
        })),
      })
      return {
        confirmation,
        message: summary.message,
        pendingConfirmations: await listConversationConfirmations(conversation.id, userId),
        reply: summary.reply,
        replyDelta: '',
        summaryStreamed: Boolean(response),
      }
    } catch (error) {
      logger.warn(
        { err: error, confirmationId, conversationId: conversation.id },
        'Completed tool results could not be summarized after cancellation'
      )
      const fallback = '操作已取消，之前完成的结果暂时无法整理。请先核对结果，再继续。'
      const visibleContent = assistantMessage.content.trim()
      const replyDelta = visibleContent ? `\n\n${fallback}` : fallback
      assistantMessage.content = visibleContent ? `${visibleContent}\n\n${fallback}` : fallback
      await assistantMessage.save()
      return {
        confirmation,
        message: assistantMessage,
        pendingConfirmations: [],
        reply: fallback,
        replyDelta,
        summaryStreamed: false,
      }
    }
  }

  const reply = confirmation.presentation.summary
  const visibleContent = assistantMessage.content.trim()
  const replyDelta = visibleContent ? `\n\n${reply}` : reply
  assistantMessage.content = visibleContent ? `${visibleContent}\n\n${reply}` : reply
  await assistantMessage.save()
  return {
    confirmation,
    message: assistantMessage,
    pendingConfirmations: [],
    reply,
    replyDelta,
    summaryStreamed: false,
  }
}
