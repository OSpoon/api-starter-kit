import { useI18n } from 'vue-i18n'
import {
  Activity,
  BookOpen,
  Check,
  Circle,
  CircleAlert,
  CircleCheck,
  FileCheck2,
  Gauge,
  ListChecks,
  Search,
  ShieldCheck,
  Terminal,
  X,
} from '@lucide/vue'
import { type Component, computed, type Ref, ref, watch } from 'vue'

import type { AiChatPlanStep, AiChatTimelineItem } from '../api'

export type AiChatTimelineMessage = {
  role?: 'user' | 'assistant'
  status?: 'pending' | 'streaming' | 'done' | 'error' | 'interrupted'
  timeline?: AiChatTimelineItem[]
}

export type TraceItemStatus = 'running' | 'error' | 'pending' | undefined

export type NormalizedTimelineStep =
  | {
      key: string
      kind: 'plan'
      item: Extract<AiChatTimelineItem, { kind: 'plan' }>
      status: TraceItemStatus
      progress: string
      steps: Array<{
        key: string
        label: string
        status: TraceItemStatus
        duration?: string
        icon: Component
      }>
    }
  | {
      key: string
      kind: 'thought'
      item: Extract<AiChatTimelineItem, { kind: 'model_text' }>
      status: TraceItemStatus
      label: string
      duration?: string
      text: string
    }
  | {
      key: string
      kind: 'tool'
      item: Extract<AiChatTimelineItem, { kind: 'tool' }>
      status: TraceItemStatus
      label: string
      description?: string
      duration?: string
      icon: Component
      isSpinning: boolean
      expandable: boolean
    }
  | {
      key: string
      kind: 'confirmation' | 'run'
      item: Extract<AiChatTimelineItem, { kind: 'confirmation' | 'run' }>
      status: TraceItemStatus
      label: string
      duration?: string
      icon: Component
      usageText?: string
    }

function formatDurationSeconds(durationMs: number) {
  if (durationMs > 0 && durationMs < 100) return '<0.1'
  return String(Math.round(durationMs / 100) / 10)
}

export function useAiChatTimeline(
  message: Ref<AiChatTimelineMessage>,
  currentTime: Ref<number | undefined>
) {
  const { t, te } = useI18n()
  function localizedOrFallback(key: string, fallback: string) {
    return te(key) ? t(key) : fallback
  }

  const userToggled = ref(false)
  const timelineOpen = ref(message.value.status === 'streaming')

  function setTimelineOpen(next: boolean) {
    userToggled.value = true
    timelineOpen.value = next
  }

  watch(
    () => message.value.status,
    (status) => {
      if (userToggled.value) return
      if (status === 'streaming' || status === 'pending') {
        timelineOpen.value = true
      } else if (status === 'done') {
        timelineOpen.value = false
      }
    }
  )

  function getPlanStepLabel(step: AiChatPlanStep) {
    return step.label ?? localizedOrFallback(`ai_chat.plan.${step.key}.${step.state}`, step.key)
  }

  function getDurationText(state: string, startedAt?: number, durationMs?: number) {
    const resolved =
      state === 'running' && startedAt !== undefined
        ? Math.max(0, (currentTime.value ?? Date.now()) - startedAt)
        : durationMs
    if (resolved === undefined) return undefined
    return state === 'running'
      ? t('ai_chat.timeline.elapsed', { duration: formatDurationSeconds(resolved) })
      : t('ai_chat.timeline.duration_seconds', { duration: formatDurationSeconds(resolved) })
  }

  function getTimelineLabel(item: AiChatTimelineItem, timeline: AiChatTimelineItem[] = []) {
    if (item.kind === 'phase') {
      if (item.name === 'model_response') {
        if (item.outcome === 'final_response')
          return t('ai_chat.timeline.phases.model_response.final_response')
        if (item.outcome === 'tool_call') {
          return t('ai_chat.timeline.phases.model_response.tool_call')
        }
        return t(`ai_chat.timeline.phases.model_response.${item.state}`)
      }
      return t(`ai_chat.timeline.phases.preparing_agent.${item.state}`)
    }
    if (item.kind === 'plan') {
      return item.steps.map(getPlanStepLabel).join(' · ')
    }
    if (item.kind === 'confirmation') {
      const action = localizedOrFallback(`ai_chat.actions.${item.action}`, item.action)
      return t('ai_chat.confirmation_separator', {
        action: item.targetLabel ? `${action} · ${item.targetLabel}` : action,
        status: t(`ai_chat.confirmation_status.${item.status}`),
      })
    }
    if (item.kind === 'run') {
      const awaitingConfirmation = timeline.some(
        (entry) => entry.kind === 'tool' && entry.phase === 'awaiting_confirmation'
      )
      return t(
        item.state === 'error'
          ? 'ai_chat.timeline.run_failed'
          : awaitingConfirmation
            ? 'ai_chat.timeline.run_waiting_confirmation'
            : 'ai_chat.timeline.run',
        { duration: formatDurationSeconds(item.durationMs) }
      )
    }
    if (item.kind === 'model_text') return item.text
    const activity = item
    const toolKey = `ai_chat.timeline.tools.${activity.name}`
    const awaitingConfirmation = activity.phase === 'awaiting_confirmation'
    const cancelledConfirmation = activity.phase === 'cancelled'
    const awaitingConfirmedTool = awaitingConfirmation && activity.detail?.toolName
    const actionKey = `ai_chat.actions.${activity.detail?.action ?? ''}`
    const actionLabel = activity.detail?.action
      ? localizedOrFallback(actionKey, activity.detail.action)
      : localizedOrFallback(toolKey, t('ai_chat.timeline.tools.generic'))
    const confirmedToolName =
      activity.name === 'confirmation_execution' &&
      activity.detail?.toolName &&
      !activity.detail.toolName.startsWith('openapi_')
        ? activity.detail.toolName
        : undefined
    const fallbackToolLabel =
      activity.name && !activity.name.startsWith('openapi_')
        ? activity.name
        : t('ai_chat.timeline.tools.generic')
    const toolNotRegistered = activity.errorCode === 'tool_not_registered'
    const toolLabel =
      toolNotRegistered && !activity.displayName
        ? t('ai_chat.timeline.tool_not_registered')
        : cancelledConfirmation
          ? t('ai_chat.timeline.tools.action_cancelled', { action: actionLabel })
          : activity.displayName
            ? activity.displayName
            : activity.detail?.skillCode
              ? t('ai_chat.timeline.tools.skill_named', {
                  name: activity.detail.skillName ?? activity.detail.skillCode,
                })
              : confirmedToolName
                ? t('ai_chat.timeline.tools.confirmation_execution_with_tool', {
                    toolName: confirmedToolName,
                  })
                : awaitingConfirmedTool && !activity.detail?.toolName?.startsWith('openapi_')
                  ? t('ai_chat.timeline.tools.confirmation_execution_with_tool', {
                      toolName: activity.detail?.toolName,
                    })
                  : awaitingConfirmation
                    ? actionLabel
                    : localizedOrFallback(toolKey, fallbackToolLabel)
    const stateKey = `ai_chat.timeline.states.${activity.state}`
    const stateLabel =
      awaitingConfirmation || cancelledConfirmation
        ? ''
        : t(activity.errorCode ? 'ai_chat.timeline.states.error' : stateKey)
    const errorMessage = toolNotRegistered
      ? t('ai_chat.timeline.error_reason_separator', {
          message: t('ai_chat.timeline.tool_not_registered'),
        })
      : activity.state === 'error' && activity.message && !awaitingConfirmation
        ? t('ai_chat.timeline.error_reason_separator', { message: activity.message })
        : ''
    if (activity.name === 'bash' && !toolNotRegistered) {
      return `${t(`ai_chat.timeline.bash_states.${activity.state}`)}${errorMessage}`
    }
    const localizedTool = localizedOrFallback(toolKey, '')
    if (localizedTool && !awaitingConfirmation && !cancelledConfirmation) {
      return `${stateLabel}${localizedTool}${errorMessage}`.trim()
    }
    if (
      activity.displayName &&
      !activity.displayName.startsWith('mcp__') &&
      !awaitingConfirmation &&
      !cancelledConfirmation
    ) {
      return `${stateLabel.trim()} ${activity.displayName}${errorMessage}`.trim()
    }
    if (activity.name.startsWith('mcp__') && !awaitingConfirmation && !cancelledConfirmation) {
      const parts = activity.name.slice('mcp__'.length).split('__').filter(Boolean)
      const readable = parts.map((part) => part.replaceAll('_', ' ').trim()).join(' · ')
      return `${stateLabel.trim()} ${readable}${errorMessage}`.trim()
    }
    return `${stateLabel}${toolLabel}${errorMessage}`
  }

  function getToolIcon(item: Extract<AiChatTimelineItem, { kind: 'tool' }>): Component {
    if (item.phase === 'cancelled') return X
    if (item.state === 'error') return CircleAlert
    if (item.name === 'bash') return Terminal
    if (item.name === 'run_registered_query') return Search
    if (item.name === 'search_knowledge_catalog' || item.name === 'search_knowledge') {
      return BookOpen
    }
    if (item.name === 'diagnose_my_access') return ShieldCheck
    if (item.name.startsWith('propose_')) return FileCheck2
    return Check
  }

  const steps = computed<NormalizedTimelineStep[]>(() => {
    const timeline = message.value.timeline ?? []
    if (!timeline.length) return []

    const result: NormalizedTimelineStep[] = []

    for (let i = 0; i < timeline.length; i++) {
      const item = timeline[i]!

      // Omit internal runtime phases (preparing_agent / model_response).
      if (item.kind === 'phase') continue

      if (item.kind === 'plan') {
        if ((item.planType ?? 'confirmation') === 'confirmation') continue
        const status: TraceItemStatus = item.steps.some((s) => s.state === 'running')
          ? 'running'
          : item.steps.some((s) => s.state === 'pending')
            ? 'pending'
            : undefined
        result.push({
          key: `plan-${item.turn ?? 0}-${item.planType ?? 'confirmation'}-${i}`,
          kind: 'plan',
          item,
          status,
          progress: t('ai_chat.timeline.plan_progress', {
            completed: item.steps.filter((s) => s.state === 'done').length,
            total: item.steps.length,
          }),
          steps: item.steps.map((step) => ({
            key: step.key,
            label: getPlanStepLabel(step),
            status: step.state === 'done' ? undefined : step.state,
            duration: getDurationText(step.state, step.startedAt, step.durationMs),
            icon: step.state === 'done' ? Check : Circle,
          })),
        })
        continue
      }

      if (item.kind === 'model_text') {
        const text = item.text.trim()
        if (!text) continue
        result.push({
          key: `thought-${item.callId}`,
          kind: 'thought',
          item,
          status: item.streaming ? 'running' : undefined,
          label: t('ai_chat.timeline.model_text'),
          duration: getDurationText(
            item.streaming ? 'running' : 'done',
            item.startedAt,
            item.durationMs
          ),
          text,
        })
        continue
      }

      if (item.kind === 'tool') {
        const isSpinning =
          item.state === 'running' ||
          item.phase === 'awaiting_confirmation' ||
          item.phase === 'executing_confirmation'
        const status: TraceItemStatus =
          item.state === 'error' || item.errorCode ? 'error' : isSpinning ? 'running' : undefined
        const duration = getDurationText(item.state, item.startedAt, item.durationMs)
        const expandable = Boolean(
          item.detail?.inputPreview ||
          item.detail?.outputPreview ||
          item.detail?.templateCode ||
          item.detail?.parameterSummary?.length ||
          item.detail?.resultCount != null
        )
        result.push({
          key: `tool-${item.callId ?? `${item.name}-${i}`}`,
          kind: 'tool',
          item,
          status,
          label: getTimelineLabel(item, timeline),
          duration,
          icon: getToolIcon(item),
          isSpinning,
          expandable,
        })
        continue
      }

      if (item.kind === 'confirmation') {
        result.push({
          key: `confirmation-${item.action}-${item.completedAt}-${i}`,
          kind: 'confirmation',
          item,
          status: item.status === 'failed' ? 'error' : undefined,
          label: getTimelineLabel(item, timeline),
          icon: item.status === 'failed' ? CircleAlert : CircleCheck,
        })
        continue
      }

      if (item.kind === 'run') {
        const usageParts = [
          t('ai_chat.timeline.run_usage', {
            calls: item.usage.modelCalls,
            tokens: item.usage.totalTokens,
          }),
        ]
        if (item.usage.compactionCalls) {
          usageParts.push(
            t('ai_chat.timeline.compaction_calls', { count: item.usage.compactionCalls })
          )
        }
        result.push({
          key: `run-${i}`,
          kind: 'run',
          item,
          status: item.state === 'error' ? 'error' : undefined,
          label: getTimelineLabel(item, timeline),
          usageText: usageParts.join(' · '),
          icon: Gauge,
        })
      }
    }

    return result
  })

  const activePhaseLabel = computed(() => {
    const timeline = message.value.timeline ?? []
    const activePhase = [...timeline]
      .reverse()
      .find(
        (item): item is Extract<AiChatTimelineItem, { kind: 'phase' }> =>
          item.kind === 'phase' && item.state === 'running'
      )
    return activePhase ? getTimelineLabel(activePhase, timeline) : ''
  })

  const timelineStatus = computed<TraceItemStatus>(() => {
    const timeline = message.value.timeline ?? []
    if (
      steps.value.some((s) => s.status === 'running') ||
      timeline.some((item) => item.kind === 'phase' && item.state === 'running')
    ) {
      return 'running'
    }
    if (steps.value.some((s) => s.status === 'error')) return 'error'
    return undefined
  })

  const timelineSummary = computed(() => {
    const timeline = message.value.timeline ?? []
    const toolCount = timeline.filter((item) => item.kind === 'tool').length
    const resultCount = timeline.reduce(
      (total, item) =>
        total +
        (item.kind === 'tool' && typeof item.detail?.resultCount === 'number'
          ? item.detail.resultCount
          : 0),
      0
    )
    const run = timeline.find((item) => item.kind === 'run')
    const parts: string[] = []
    if (timelineStatus.value === 'running' && activePhaseLabel.value && steps.value.length === 0) {
      parts.push(activePhaseLabel.value)
    }
    if (toolCount > 0) parts.push(t('ai_chat.timeline.tools_count', { count: toolCount }))
    if (resultCount > 0) parts.push(t('ai_chat.timeline.results_count', { count: resultCount }))
    if (run) {
      parts.push(
        t('ai_chat.timeline.duration_seconds', { duration: formatDurationSeconds(run.durationMs) })
      )
    }
    return parts.join(' · ')
  })

  const hasVisibleContent = computed(
    () =>
      message.value.role === 'assistant' &&
      (steps.value.length > 0 || Boolean(activePhaseLabel.value))
  )

  return {
    timelineOpen,
    setTimelineOpen,
    steps,
    timelineStatus,
    timelineSummary,
    hasVisibleContent,
    activePhaseLabel,
    getTimelineLabel,
  }
}
