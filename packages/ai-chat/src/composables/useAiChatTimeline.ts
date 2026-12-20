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
  LoaderCircle,
  Search,
  ShieldCheck,
  Terminal,
  X,
} from '@lucide/vue'
import { computed, nextTick, type Ref, ref, watch } from 'vue'

import type { AiChatPlanStep, AiChatTimelineItem } from '../api'

export type AiChatTimelineMessage = {
  role?: 'user' | 'assistant'
  status?: 'pending' | 'streaming' | 'done' | 'error' | 'interrupted'
  timeline?: AiChatTimelineItem[]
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
  const timelineOpen = ref(false)
  const timelineScrollArea = ref<HTMLDivElement>()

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
      activity.name === 'confirmation_execution' ? activity.detail?.toolName : undefined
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
                : awaitingConfirmedTool
                  ? t('ai_chat.timeline.tools.confirmation_execution_with_tool', {
                      toolName: activity.detail?.toolName,
                    })
                  : awaitingConfirmation
                    ? actionLabel
                    : localizedOrFallback(
                        toolKey,
                        activity.name || t('ai_chat.timeline.tools.generic')
                      )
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
    if (activity.displayName && !awaitingConfirmation && !cancelledConfirmation) {
      return `${stateLabel.trim()} ${activity.displayName}${errorMessage}`.trim()
    }
    if (activity.name === 'bash' && !toolNotRegistered) {
      return `${t(`ai_chat.timeline.bash_states.${activity.state}`)}${errorMessage}`
    }
    return `${stateLabel}${toolLabel}${errorMessage}`
  }

  function getTimelineIcon(item: AiChatTimelineItem) {
    if (item.kind === 'phase') {
      if (item.state === 'error') return CircleAlert
      return item.state === 'running' ? LoaderCircle : Check
    }
    if (item.kind === 'plan') return ListChecks
    if (item.kind === 'confirmation') return item.status === 'failed' ? CircleAlert : CircleCheck
    if (item.kind === 'run') return Gauge
    if (item.kind === 'model_text') return item.streaming ? LoaderCircle : Activity
    if (item.name === 'bash') return Terminal
    if (item.name === 'run_registered_query') return Search
    if (item.name === 'search_knowledge_catalog' || item.name === 'search_knowledge')
      return BookOpen
    if (item.name === 'diagnose_my_access') return ShieldCheck
    if (item.name.startsWith('propose_')) return FileCheck2
    if (item.state === 'error') return CircleAlert
    if (item.state === 'running') return LoaderCircle
    return Check
  }

  function getPlanStepIcon(step: AiChatPlanStep) {
    if (step.state === 'running') return LoaderCircle
    if (step.state === 'done') return Check
    return Circle
  }

  function getPlanStepDurationMs(step: AiChatPlanStep) {
    if (step.state === 'running' && step.startedAt !== undefined) {
      return Math.max(0, (currentTime.value ?? Date.now()) - step.startedAt)
    }
    return step.durationMs
  }

  function getPlanStepDurationLabel(step: AiChatPlanStep) {
    const durationMs = getPlanStepDurationMs(step)
    if (durationMs === undefined) return ''
    if (step.state === 'running') {
      return t('ai_chat.timeline.elapsed', { duration: formatDurationSeconds(durationMs) })
    }
    return t('ai_chat.timeline.duration_seconds', { duration: formatDurationSeconds(durationMs) })
  }

  function getPlanStepLabel(step: AiChatPlanStep) {
    return step.label ?? t(`ai_chat.plan.${step.key}.${step.state}`)
  }

  function getConfirmationPlanForTool(
    tool: AiChatTimelineItem,
    items: AiChatTimelineItem[]
  ): Extract<AiChatTimelineItem, { kind: 'plan' }> | undefined {
    if (
      tool.kind !== 'tool' ||
      (!tool.displayName && tool.phase !== 'cancelled') ||
      ![
        'preparing_action',
        'awaiting_confirmation',
        'executing_confirmation',
        'confirmed',
        'cancelled',
      ].includes(tool.phase ?? '')
    ) {
      return undefined
    }
    return items.find(
      (item): item is Extract<AiChatTimelineItem, { kind: 'plan' }> =>
        item.kind === 'plan' &&
        (item.planType ?? 'confirmation') === 'confirmation' &&
        item.steps.some((step) => step.key === 'await_confirmation')
    )
  }

  function isPlanMergedWithTool(plan: AiChatTimelineItem, items: AiChatTimelineItem[]) {
    return (
      plan.kind === 'plan' && items.some((item) => getConfirmationPlanForTool(item, items) === plan)
    )
  }

  function getMergedToolStatusLabel(
    tool: Extract<AiChatTimelineItem, { kind: 'tool' }>,
    plan: Extract<AiChatTimelineItem, { kind: 'plan' }>
  ) {
    if (tool.phase === 'awaiting_confirmation') {
      return t('ai_chat.plan.await_confirmation.running')
    }
    if (tool.phase === 'executing_confirmation') {
      return t('ai_chat.timeline.merged_tool.executing')
    }
    if (tool.phase === 'cancelled') return t('ai_chat.timeline.merged_tool.cancelled')
    if (tool.state === 'error') {
      return `${t('ai_chat.timeline.states.error')}${tool.message ? t('ai_chat.timeline.error_reason_separator', { message: tool.message }) : ''}`
    }
    if (tool.phase === 'confirmed') return t('ai_chat.timeline.states.done').trim()
    const runningStep = plan.steps.find((step) => step.state === 'running')
    return runningStep
      ? getPlanStepLabel(runningStep)
      : t(`ai_chat.timeline.states.${tool.state}`).trim()
  }

  function getMergedToolIcon(tool: Extract<AiChatTimelineItem, { kind: 'tool' }>) {
    if (tool.state === 'error') return CircleAlert
    if (tool.phase === 'awaiting_confirmation' || tool.phase === 'executing_confirmation') {
      return LoaderCircle
    }
    if (tool.phase === 'cancelled') return X
    return tool.state === 'running' ? LoaderCircle : Check
  }

  function getMergedToolDurationLabel(
    tool: Extract<AiChatTimelineItem, { kind: 'tool' }>,
    plan: Extract<AiChatTimelineItem, { kind: 'plan' }>
  ) {
    if (tool.phase === 'awaiting_confirmation') {
      const step = plan.steps.find(
        (item) => item.key === 'await_confirmation' && item.state === 'running'
      )
      return step ? getPlanStepDurationLabel(step) : getTimelineDurationLabel(tool)
    }
    return getTimelineDurationLabel(tool)
  }

  function isMergedToolActive(tool: Extract<AiChatTimelineItem, { kind: 'tool' }>) {
    return (
      tool.state === 'running' ||
      tool.phase === 'awaiting_confirmation' ||
      tool.phase === 'executing_confirmation'
    )
  }

  function isTimelineActive(item: AiChatTimelineItem) {
    if (item.kind === 'model_text') return Boolean(item.streaming)
    return (item.kind === 'tool' || item.kind === 'phase') && item.state === 'running'
  }

  function getTimelineDurationMs(item: AiChatTimelineItem) {
    if (item.kind !== 'tool' && item.kind !== 'phase') return undefined
    if (item.state === 'running' && item.startedAt !== undefined) {
      return Math.max(0, (currentTime.value ?? Date.now()) - item.startedAt)
    }
    return item.durationMs
  }

  function getTimelineDurationLabel(item: AiChatTimelineItem) {
    const durationMs = getTimelineDurationMs(item)
    if (durationMs === undefined) return ''
    if ((item.kind === 'tool' || item.kind === 'phase') && item.state === 'running') {
      return t('ai_chat.timeline.elapsed', { duration: formatDurationSeconds(durationMs) })
    }
    return t('ai_chat.timeline.duration_seconds', { duration: formatDurationSeconds(durationMs) })
  }

  function getTraceStatus(item: AiChatTimelineItem): 'running' | 'error' | 'pending' | undefined {
    if (item.kind === 'model_text') return item.streaming ? 'running' : undefined
    if (item.kind === 'phase') {
      if (item.state === 'error') return 'error'
      return item.state === 'running' ? 'running' : undefined
    }
    if (item.kind === 'run') return item.state === 'error' ? 'error' : undefined
    if (item.kind === 'confirmation') return item.status === 'failed' ? 'error' : undefined
    if (item.kind !== 'tool') return undefined
    if (item.state === 'error' || item.errorCode) return 'error'
    return item.state === 'running' || isMergedToolActive(item) ? 'running' : undefined
  }

  function getTimelineStatus(timeline: AiChatTimelineItem[]) {
    if (
      timeline.some(
        (item) =>
          getTraceStatus(item) === 'running' ||
          (item.kind === 'plan' && getPlanStatus(item) === 'running')
      )
    ) {
      return 'running'
    }
    return timeline.some((item) => getTraceStatus(item) === 'error') ? 'error' : undefined
  }

  function getPlanStatus(plan: Extract<AiChatTimelineItem, { kind: 'plan' }>) {
    if (plan.steps.some((step) => step.state === 'running')) return 'running'
    return plan.steps.some((step) => step.state === 'pending') ? 'pending' : undefined
  }

  function getPlanProgress(plan: Extract<AiChatTimelineItem, { kind: 'plan' }>) {
    return t('ai_chat.timeline.plan_progress', {
      completed: plan.steps.filter((step) => step.state === 'done').length,
      total: plan.steps.length,
    })
  }

  watch(
    () => [message.value.status, message.value.timeline] as const,
    ([status, timeline]) => {
      if (status !== 'streaming' && !timeline?.some(isTimelineActive)) return
      nextTick(() => {
        const element = timelineScrollArea.value
        if (element) element.scrollTop = element.scrollHeight
      })
    },
    { deep: true, flush: 'post', immediate: true }
  )

  function getTimelineSummary(timeline: AiChatTimelineItem[]) {
    const toolCount = timeline.filter((item) => item.kind === 'tool').length
    const planCount = timeline.reduce(
      (total, item) => total + (item.kind === 'plan' ? item.steps.length : 0),
      0
    )
    const resultCount = timeline.reduce(
      (total, item) =>
        total +
        (item.kind === 'tool' && typeof item.detail?.resultCount === 'number'
          ? item.detail.resultCount
          : 0),
      0
    )
    const run = timeline.find((item) => item.kind === 'run')
    const parts = []
    if (toolCount > 0) parts.push(t('ai_chat.timeline.tools_count', { count: toolCount }))
    if (planCount > 0) parts.push(t('ai_chat.timeline.steps_count', { count: planCount }))
    if (resultCount > 0) parts.push(t('ai_chat.timeline.results_count', { count: resultCount }))
    if (run) {
      parts.push(
        t('ai_chat.timeline.duration_seconds', { duration: formatDurationSeconds(run.durationMs) })
      )
    }
    return parts.join(' · ')
  }

  function shouldOpenTimeline(message: AiChatTimelineMessage) {
    if (!message.status || message.status === 'done') return false
    if (message.timeline?.some((item) => item.kind === 'tool' || item.kind === 'model_text')) {
      return true
    }
    if (message.status === 'streaming') return true
    if (message.status === 'pending' && message.timeline?.some((item) => item.kind === 'phase')) {
      return true
    }
    return Boolean(
      message.timeline?.some(
        (item) =>
          (item.kind === 'tool' && (item.state === 'running' || item.state === 'error')) ||
          (item.kind === 'phase' && item.state === 'running') ||
          (item.kind === 'tool' && item.name.startsWith('propose_'))
      )
    )
  }

  watch(
    () => [message.value.status, message.value.timeline] as const,
    () => {
      if (shouldOpenTimeline(message.value)) timelineOpen.value = true
      else if (!message.value.status || message.value.status === 'done') timelineOpen.value = false
    },
    { immediate: true }
  )

  const timelineSections = computed(() => getTimelineSections(message.value.timeline ?? []))

  function getTimelineSections(timeline: AiChatTimelineItem[]) {
    const turns = new Map<number, AiChatTimelineItem[]>()
    let currentTurn = 0
    for (const item of timeline) {
      if (item.kind === 'phase' && item.name === 'preparing_agent') {
        currentTurn += 1
      }
      const turn = item.kind === 'plan' && item.turn ? item.turn : Math.max(currentTurn, 1)
      const items = turns.get(turn) ?? []
      items.push(item)
      turns.set(turn, items)
    }
    return [...turns].map(([turn, items]) => ({
      key: `turn-${turn}`,
      items,
    }))
  }

  return {
    timelineOpen,
    timelineScrollArea,
    timelineSections,
    getTimelineStatus,
    getTimelineSummary,
    isPlanMergedWithTool,
    isMergedToolActive,
    getPlanStatus,
    getPlanProgress,
    getPlanStepIcon,
    getPlanStepLabel,
    getPlanStepDurationMs,
    getPlanStepDurationLabel,
    getTraceStatus,
    isTimelineActive,
    getTimelineIcon,
    getMergedToolIcon,
    getMergedToolStatusLabel,
    getMergedToolDurationLabel,
    getConfirmationPlanForTool,
    getTimelineLabel,
    getTimelineDurationMs,
    getTimelineDurationLabel,
  }
}
