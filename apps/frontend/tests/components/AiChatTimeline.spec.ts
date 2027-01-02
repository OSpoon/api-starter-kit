import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { defineComponent, ref } from 'vue'
import { createI18n } from 'vue-i18n'

import type { AiChatTimelineItem } from '@api-starter-kit/ai-chat/api'
import { useAiChatTimeline } from '@api-starter-kit/ai-chat/composables/useAiChatTimeline'

const i18n = createI18n({
  legacy: false,
  locale: 'zh-CN',
  messages: {
    'zh-CN': {
      ai_chat: {
        timeline: {
          states: {
            running: '正在',
            done: '已完成',
            error: '执行失败',
          },
          tools: {
            generic: '执行工具',
            confirmation_execution_with_tool: '执行工具：{toolName}',
          },
          error_reason_separator: '：{message}',
        },
      },
    },
  },
})

function resolveLabel(item: AiChatTimelineItem) {
  let label = ''
  const Harness = defineComponent({
    setup() {
      const message = ref({ role: 'assistant' as const, status: 'done' as const, timeline: [item] })
      const now = ref<number | undefined>(undefined)
      const { getTimelineLabel } = useAiChatTimeline(message, now)
      label = getTimelineLabel(item, [item])
      return () => null
    },
  })
  mount(Harness, { global: { plugins: [i18n] } })
  return label
}

describe('useAiChatTimeline OpenAPI tool labels', () => {
  it('hides raw openapi_* names when displayName is missing', () => {
    const label = resolveLabel({
      kind: 'tool',
      name: 'openapi_get_get_api_v1_system_users',
      state: 'done',
      callId: 'call-1',
    })

    expect(label).toBe('已完成执行工具')
    expect(label).not.toContain('openapi_')
  })

  it('uses displayName when provided for openapi_* tools', () => {
    const label = resolveLabel({
      kind: 'tool',
      name: 'openapi_get_get_api_v1_system_audit_logs',
      displayName: '查询审计日志',
      state: 'done',
      callId: 'call-2',
    })

    expect(label).toBe('已完成 查询审计日志')
    expect(label).not.toContain('openapi_')
  })

  it('hides raw openapi_* toolName in confirmation_execution fallback', () => {
    const label = resolveLabel({
      kind: 'tool',
      name: 'confirmation_execution',
      state: 'done',
      callId: 'call-3',
      detail: { toolName: 'openapi_get_get_api_v1_system_roles_id' },
    })

    expect(label).not.toContain('openapi_')
  })

  it('omits completed preparing_agent and model_response phase rows from steps', () => {
    let stepKinds: string[] = []
    const timeline: AiChatTimelineItem[] = [
      { kind: 'phase', name: 'preparing_agent', state: 'done', callId: 'prep-1', startedAt: 1 },
      {
        kind: 'phase',
        name: 'model_response',
        state: 'done',
        callId: 'resp-1',
        startedAt: 2,
        outcome: 'tool_call',
      },
      {
        kind: 'tool',
        name: 'search_knowledge',
        displayName: '检索文档内容',
        state: 'done',
        callId: 'tool-1',
      },
    ]
    const Harness = defineComponent({
      setup() {
        const message = ref({ role: 'assistant' as const, status: 'done' as const, timeline })
        const now = ref<number | undefined>(undefined)
        const { steps } = useAiChatTimeline(message, now)
        stepKinds = steps.value.map((s) => s.kind)
        return () => null
      },
    })
    mount(Harness, { global: { plugins: [i18n] } })

    expect(stepKinds).toEqual(['tool'])
  })

  it('hides legacy plans with missing planType as confirmation plans', () => {
    let stepKinds: string[] = []
    const timeline: AiChatTimelineItem[] = [
      {
        kind: 'plan',
        steps: [{ key: 'custom_unknown_step', state: 'pending' }],
      },
    ]
    const Harness = defineComponent({
      setup() {
        const message = ref({ role: 'assistant' as const, status: 'done' as const, timeline })
        const now = ref<number | undefined>(undefined)
        const { steps } = useAiChatTimeline(message, now)
        stepKinds = steps.value.map((s) => s.kind)
        return () => null
      },
    })
    mount(Harness, { global: { plugins: [i18n] } })

    expect(stepKinds).toEqual([])
  })

  it('falls back safely for unknown task plan step keys', () => {
    let stepKinds: string[] = []
    let planStepLabel = ''
    const timeline: AiChatTimelineItem[] = [
      {
        kind: 'plan',
        planType: 'task',
        steps: [{ key: 'custom_unknown_step', state: 'pending' }],
      },
    ]
    const Harness = defineComponent({
      setup() {
        const message = ref({ role: 'assistant' as const, status: 'done' as const, timeline })
        const now = ref<number | undefined>(undefined)
        const { steps } = useAiChatTimeline(message, now)
        stepKinds = steps.value.map((s) => s.kind)
        const plan = steps.value[0]
        if (plan?.kind === 'plan') {
          planStepLabel = plan.steps[0]?.label ?? ''
        }
        return () => null
      },
    })
    mount(Harness, { global: { plugins: [i18n] } })

    expect(stepKinds).toEqual(['plan'])
    expect(planStepLabel).toBe('custom_unknown_step')
  })
})
