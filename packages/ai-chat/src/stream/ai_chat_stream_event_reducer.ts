import type { Ref } from 'vue'

import type {
  AiChatCredentialDisclosure,
  AiChatPendingConfirmation,
  AiChatRunMeta,
  AiChatStreamEvent,
  AiChatTimelineItem,
} from '../api'
import type { LocalAiChatMessage } from '../types'

function upsertTimelineItem(
  assistantMessage: LocalAiChatMessage,
  next: AiChatTimelineItem,
  match: (item: AiChatTimelineItem) => boolean
) {
  const timeline = assistantMessage.timeline ?? []
  const index = timeline.findIndex(match)
  if (index >= 0) timeline[index] = next
  else timeline.push(next)
  assistantMessage.timeline = [...timeline]
}

export function applyAiChatStreamEvent(
  event: AiChatStreamEvent,
  assistantMessage: LocalAiChatMessage,
  state: {
    credentialDisclosure?: Ref<AiChatCredentialDisclosure | null>
    runMeta: Ref<AiChatRunMeta | null>
  },
  updateAssistantMessage: () => void,
  onConfirmation: (confirmation: AiChatPendingConfirmation) => void
) {
  switch (event.type) {
    case 'delta':
      assistantMessage.content += event.content
      assistantMessage.status = 'streaming'
      updateAssistantMessage()
      return true
    case 'agent_status': {
      const activity: AiChatTimelineItem = {
        kind: 'tool',
        name: event.name,
        state: event.state,
        callId: event.callId,
        startedAt: event.startedAt,
        displayName: event.displayName,
        durationMs: event.durationMs,
        message: event.message,
        errorCode: event.errorCode,
        phase: event.phase,
        detail: event.detail,
      }
      upsertTimelineItem(
        assistantMessage,
        activity,
        (item) => item.kind === 'tool' && item.callId === event.callId
      )
      updateAssistantMessage()
      return true
    }
    case 'agent_plan': {
      const planType = event.planType ?? 'task'
      const turn = event.turn ?? 1
      upsertTimelineItem(
        assistantMessage,
        { kind: 'plan', turn, planType, steps: event.steps },
        (item) =>
          item.kind === 'plan' &&
          (item.planType ?? 'task') === planType &&
          (item.turn === turn || (turn === 1 && item.turn === undefined))
      )
      updateAssistantMessage()
      return true
    }
    case 'agent_model_text': {
      const existing = assistantMessage.timeline?.find(
        (item): item is Extract<AiChatTimelineItem, { kind: 'model_text' }> =>
          item.kind === 'model_text' && item.callId === event.callId
      )
      upsertTimelineItem(
        assistantMessage,
        existing
          ? {
              ...existing,
              text: event.append ? existing.text + event.text : event.text,
              streaming: event.streaming,
              ...(event.startedAt !== undefined ? { startedAt: event.startedAt } : {}),
              ...(event.durationMs !== undefined ? { durationMs: event.durationMs } : {}),
            }
          : {
              kind: 'model_text',
              callId: event.callId,
              text: event.text,
              streaming: event.streaming,
              ...(event.startedAt !== undefined ? { startedAt: event.startedAt } : {}),
              ...(event.durationMs !== undefined ? { durationMs: event.durationMs } : {}),
            },
        (item) => item.kind === 'model_text' && item.callId === event.callId
      )
      assistantMessage.status = 'streaming'
      updateAssistantMessage()
      return true
    }
    case 'agent_model_text_clear':
      assistantMessage.timeline = assistantMessage.timeline?.filter(
        (item) => !(item.kind === 'model_text' && item.callId === event.callId)
      )
      updateAssistantMessage()
      return true
    case 'agent_citations':
      assistantMessage.citations = event.citations
      updateAssistantMessage()
      return true
    case 'credential_disclosure':
      if (state.credentialDisclosure) state.credentialDisclosure.value = event.credential
      return true
    case 'run':
      state.runMeta.value = {
        agentRunId: event.agentRunId,
        usage: event.usage,
        durationMs: event.durationMs,
      }
      assistantMessage.timeline = [
        ...(assistantMessage.timeline ?? []).filter((item) => item.kind !== 'run'),
        { kind: 'run', durationMs: event.durationMs, usage: event.usage },
      ]
      updateAssistantMessage()
      return true
    case 'agent_confirmation':
      onConfirmation(event)
      return true
    default:
      return false
  }
}
