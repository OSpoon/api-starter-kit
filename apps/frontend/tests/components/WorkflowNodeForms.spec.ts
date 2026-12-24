import { Checkbox } from '@api-starter-kit/ui/checkbox'
import { Select } from '@api-starter-kit/ui/select'
import { mount, flushPromises } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'

import { createI18n } from 'vue-i18n'
import { reactive } from 'vue'
import WorkflowNodeCard, {
  type WorkflowNodeCardData,
} from '@/features/ai-workflows/components/WorkflowNodeCard.vue'
import zh from '@/locales/zh-CN.json'
import en from '@/locales/en.json'

const i18n = createI18n({ legacy: false, locale: 'zh-CN', messages: { 'zh-CN': zh, en } })

import WorkflowConditionEditor from '@/features/ai-workflows/components/WorkflowConditionEditor.vue'
import WorkflowStartInputs from '@/features/ai-workflows/components/WorkflowStartInputs.vue'
import {
  parseWorkflowCondition,
  serializeWorkflowCondition,
} from '@/features/ai-workflows/composables/workflowConditions'
import { workflowInputsSchema } from '@/features/ai-workflows/composables/workflowNodeForms'

describe('Workflow node forms', () => {
  it('uses shared selects and checkbox without rewriting existing inputs on mount', async () => {
    const fields = [
      {
        key: 'dataSourceId',
        label: '数据源',
        type: 'number' as const,
        defaultValue: '0',
        required: false,
      },
    ]
    const wrapper = mount(WorkflowStartInputs, {
      global: { plugins: [i18n] },
      props: { modelValue: fields },
    })
    await flushPromises()
    expect(wrapper.findAll('[role="combobox"]')).toHaveLength(1)
    expect(wrapper.findComponent(Checkbox).exists()).toBe(true)
    expect(wrapper.findAllComponents(Select)).toHaveLength(1)
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    await wrapper.get('[role="checkbox"]').trigger('click')
    await flushPromises()
    expect((wrapper.emitted('update:modelValue')?.at(-1)?.[0] as typeof fields)[0]?.required).toBe(
      true
    )
    wrapper.unmount()
  })

  it('validates required and duplicate variable names', () => {
    const schema = workflowInputsSchema((key) => key)
    expect(schema.safeParse({ fields: [{ key: '', label: 'Name', type: 'string' }] }).success).toBe(
      false
    )
    expect(
      schema.safeParse({
        fields: [
          { key: 'same', label: 'First', type: 'string' },
          { key: 'same', label: 'Second', type: 'number' },
        ],
      }).success
    ).toBe(false)
  })

  it('opens a comparison as visual controls and keeps incomplete added rules in visual mode', async () => {
    const wrapper = mount(WorkflowConditionEditor, {
      global: { plugins: [i18n] },
      props: { modelValue: 'dataSourceId > 0', variables: ['dataSourceId', 'question'] },
    })
    await flushPromises()
    expect(wrapper.findAll('[role="combobox"]')).toHaveLength(2)
    expect(wrapper.find('textarea').exists()).toBe(false)
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    const add = wrapper
      .findAll('button')
      .find((button) =>
        button.text().includes(i18n.global.t('ai_workflows.canvas.condition_add_and'))
      )!
    await add.trigger('click')
    await flushPromises()
    const expression = wrapper.emitted('update:modelValue')?.at(-1)?.[0] as string
    expect(expression).toContain('&&')
    await wrapper.setProps({ modelValue: expression })
    await flushPromises()
    expect(wrapper.find('textarea').exists()).toBe(false)
    expect(wrapper.findAll('[role="combobox"]')).toHaveLength(4)
    await vi.waitFor(() => expect(wrapper.emitted('validation')?.at(-1)).toEqual([false]))
    wrapper.unmount()
  })

  it('preserves unsupported legacy expressions in advanced mode', async () => {
    const expression = '(legacy custom expression)'
    const wrapper = mount(WorkflowConditionEditor, {
      global: { plugins: [i18n] },
      props: { modelValue: expression, variables: [] },
    })
    await flushPromises()
    expect(wrapper.get('textarea').element.value).toBe(expression)
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    wrapper.unmount()
  })

  it('roundtrips AND/OR groups, nested paths, truthy checks and quoted values', () => {
    const expression =
      'dataSourceId > 0 && payload.state == "ready" || question contains "hello world" || approved'
    const groups = parseWorkflowCondition(expression)!
    expect(groups.map((group) => group.length)).toEqual([2, 1, 1])
    expect(groups[0]?.[0]).toEqual({ variable: 'dataSourceId', operator: '>', value: '0' })
    expect(groups[0]?.[1]?.variable).toBe('payload.state')
    expect(parseWorkflowCondition(serializeWorkflowCondition(groups))).toEqual(groups)
    expect(parseWorkflowCondition('value === 1')?.[0]?.[0]?.operator).toBe('==')
    expect(parseWorkflowCondition('unhandled(function())')).toBeNull()
  })
  it('renders condition forms with both real locale catalogs', async () => {
    for (const locale of ['zh-CN', 'en'] as const) {
      i18n.global.locale.value = locale
      const wrapper = mount(WorkflowConditionEditor, {
        global: { plugins: [i18n] },
        props: { modelValue: 'dataSourceId > 0', variables: ['dataSourceId'] },
      })
      await flushPromises()
      expect(wrapper.findAll('[role="combobox"]')).toHaveLength(2)
      expect(wrapper.text()).toContain(i18n.global.t('ai_workflows.canvas.condition_operator'))
      wrapper.unmount()
    }
    i18n.global.locale.value = 'zh-CN'
  })

  it('does not turn node form initialization into a graph edit', async () => {
    for (const nodeType of ['start', 'condition'] as const) {
      const changes: Partial<WorkflowNodeCardData>[] = []
      const data: WorkflowNodeCardData = reactive({
        nodeType,
        label: nodeType,
        inputSchema: [
          { key: 'question', type: 'string', label: '问题', required: true },
          {
            key: 'dataSourceId',
            type: 'number',
            label: '数据源 ID（0 表示自动选择）',
            defaultValue: '0',
          },
          { key: 'previewLimit', type: 'number', label: '预览行数', defaultValue: '20' },
        ],
        expression: 'dataSourceId > 0',
        onChange: (_id, patch) => {
          changes.push(patch)
          Object.assign(data, patch)
        },
      })
      const wrapper = mount(WorkflowNodeCard, {
        global: { plugins: [i18n], stubs: { Handle: true } },
        props: { id: nodeType, data },
      })
      await flushPromises()
      expect(
        changes.filter((patch) => Object.keys(patch).some((key) => key !== 'formValid'))
      ).toEqual([])
      wrapper.unmount()
    }
  })
})
