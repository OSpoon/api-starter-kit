<script setup lang="ts">
import { Button } from '@api-starter-kit/ui/button'
import { FormControl, FormField, FormItem, FormLabel, FormMessage } from '@api-starter-kit/ui/form'
import { Input } from '@api-starter-kit/ui/input'
import { Label } from '@api-starter-kit/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@api-starter-kit/ui/select'
import { Textarea } from '@api-starter-kit/ui/textarea'
import { Plus, X } from '@lucide/vue'
import { toTypedSchema } from '@vee-validate/zod'
import { useForm } from 'vee-validate'
import { computed, ref, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import {
  parseWorkflowCondition,
  serializeWorkflowCondition,
  type WorkflowConditionGroups,
  workflowConditionOperators,
} from '../composables/workflowConditions'
import { workflowConditionsSchema } from '../composables/workflowNodeForms'

const props = defineProps<{ modelValue: string; variables: string[]; locked?: boolean }>()
const emit = defineEmits<{ 'update:modelValue': [value: string]; validation: [valid: boolean] }>()
const { t } = useI18n()
const editorId = useId()
const parsed = computed(() => parseWorkflowCondition(props.modelValue))
const advanced = ref(parsed.value === null)
const form = useForm({
  validationSchema: computed(() => toTypedSchema(workflowConditionsSchema(t))),
  initialValues: { groups: parsed.value ?? [[{ variable: '', operator: 'truthy', value: '' }]] },
})
let lastEmitted: string | null = null
watch(
  () => props.modelValue,
  (value) => {
    if (value === lastEmitted) return
    if (!parsed.value) {
      advanced.value = true
      return
    }
    if (JSON.stringify(parsed.value) !== JSON.stringify(form.values.groups))
      form.resetForm({ values: { groups: parsed.value } })
  }
)
watch(
  () => JSON.stringify(form.values.groups),
  () => {
    const groups = form.values.groups
    if (advanced.value || !groups || JSON.stringify(groups) === JSON.stringify(parsed.value)) return
    const expression = serializeWorkflowCondition(groups as WorkflowConditionGroups)
    if (expression !== props.modelValue) {
      lastEmitted = expression
      emit('update:modelValue', expression)
    }
  }
)
watch([() => form.meta.value.valid, advanced], ([valid, raw]) => emit('validation', raw || valid), {
  immediate: true,
})
const operatorLabels: Record<string, string> = {
  truthy: 'condition_truthy',
  '==': 'condition_equal',
  '!=': 'condition_not_equal',
  '>': 'condition_gt',
  '>=': 'condition_gte',
  '<': 'condition_lt',
  '<=': 'condition_lte',
  contains: 'condition_contains',
}
function setGroups(groups: WorkflowConditionGroups) {
  if (!props.locked) form.setFieldValue('groups', groups)
}
function addRule(groupIndex: number) {
  const groups = (form.values.groups ?? []).map((group) =>
    group.map((rule) => ({ ...rule }))
  ) as WorkflowConditionGroups
  groups[groupIndex]!.push({ variable: '', operator: '==', value: '' })
  setGroups(groups)
}
function addGroup() {
  setGroups([
    ...((form.values.groups as WorkflowConditionGroups) ?? []),
    [{ variable: '', operator: '==', value: '' }],
  ])
}
function removeRule(groupIndex: number, ruleIndex: number) {
  const groups = (form.values.groups ?? []).map((group) =>
    group.map((rule) => ({ ...rule }))
  ) as WorkflowConditionGroups
  groups[groupIndex]!.splice(ruleIndex, 1)
  if (!groups[groupIndex]!.length) groups.splice(groupIndex, 1)
  setGroups(groups)
}
</script>

<template>
  <div class="space-y-2">
    <template v-if="!advanced">
      <template v-for="(group, groupIndex) in form.values.groups" :key="groupIndex">
        <div v-if="groupIndex" class="text-center text-[11px] font-medium text-muted-foreground">
          {{ t('ai_workflows.canvas.condition_or') }}
        </div>
        <div class="space-y-2 rounded-md border bg-muted/20 p-2">
          <div v-for="(rule, ruleIndex) in group" :key="ruleIndex" class="space-y-2">
            <div v-if="ruleIndex" class="text-[11px] text-muted-foreground">
              {{ t('ai_workflows.canvas.condition_and') }}
            </div>
            <div
              class="grid min-w-0 grid-cols-[minmax(0,1.35fr)_minmax(136px,0.9fr)_minmax(0,1fr)_auto] items-start gap-2"
            >
              <FormField
                v-slot="{ componentField }"
                :name="`groups[${groupIndex}][${ruleIndex}].variable`"
                :validate-on-blur="false"
              >
                <FormItem class="min-w-0 gap-1">
                  <FormLabel class="text-[11px]">{{
                    t('ai_workflows.canvas.condition_variable')
                  }}</FormLabel>
                  <Select v-bind="componentField" :disabled="locked">
                    <FormControl
                      ><SelectTrigger class="h-9 w-full min-w-0 font-mono text-xs"
                        ><SelectValue
                          :placeholder="
                            t('ai_workflows.canvas.condition_select_variable')
                          " /></SelectTrigger
                    ></FormControl>
                    <SelectContent>
                      <SelectItem
                        v-for="variable in [
                          ...new Set([...variables, ...(rule.variable ? [rule.variable] : [])]),
                        ]"
                        :key="variable"
                        :value="variable"
                        >{{ variable }}</SelectItem
                      >
                    </SelectContent>
                  </Select>
                  <FormMessage class="text-[10px]" />
                </FormItem>
              </FormField>
              <FormField
                v-slot="{ componentField }"
                :name="`groups[${groupIndex}][${ruleIndex}].operator`"
                :validate-on-blur="false"
              >
                <FormItem class="min-w-0 gap-1">
                  <FormLabel class="text-[11px]">{{
                    t('ai_workflows.canvas.condition_operator')
                  }}</FormLabel>
                  <Select v-bind="componentField" :disabled="locked">
                    <FormControl
                      ><SelectTrigger class="h-9 w-full min-w-0 text-xs"
                        ><SelectValue /></SelectTrigger
                    ></FormControl>
                    <SelectContent
                      ><SelectItem
                        v-for="operator in workflowConditionOperators"
                        :key="operator"
                        :value="operator"
                        >{{ t(`ai_workflows.canvas.${operatorLabels[operator]}`) }}</SelectItem
                      ></SelectContent
                    >
                  </Select>
                  <FormMessage class="text-[10px]" />
                </FormItem>
              </FormField>
              <FormField
                v-if="rule.operator !== 'truthy'"
                v-slot="{ componentField }"
                :name="`groups[${groupIndex}][${ruleIndex}].value`"
                :validate-on-blur="false"
              >
                <FormItem class="min-w-0 gap-1">
                  <FormLabel class="text-[11px]">{{
                    t('ai_workflows.canvas.condition_value')
                  }}</FormLabel>
                  <FormControl
                    ><Input
                      v-bind="componentField"
                      :disabled="locked"
                      class="h-9 w-full font-mono text-xs"
                  /></FormControl>
                  <FormMessage class="text-[10px]" />
                </FormItem>
              </FormField>
              <Button
                v-if="group.length > 1 || (form.values.groups?.length ?? 0) > 1"
                type="button"
                size="icon"
                variant="ghost"
                class="mt-5 size-7"
                :disabled="locked"
                :title="t('ai_workflows.canvas.condition_remove')"
                :aria-label="t('ai_workflows.canvas.condition_remove')"
                @click="removeRule(groupIndex, ruleIndex)"
                ><X class="size-3.5"
              /></Button>
            </div>
          </div>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            class="h-9 w-full text-xs"
            :disabled="locked"
            @click="addRule(groupIndex)"
            ><Plus class="size-3" />{{ t('ai_workflows.canvas.condition_add_and') }}</Button
          >
        </div>
      </template>
      <Button
        type="button"
        size="sm"
        variant="outline"
        class="h-9 w-full text-xs"
        :disabled="locked"
        @click="addGroup"
        ><Plus class="size-3" />{{ t('ai_workflows.canvas.condition_add_or') }}</Button
      >
    </template>
    <div v-else class="space-y-1">
      <Label class="text-[11px]" :for="editorId">{{
        t('ai_workflows.canvas.node_expression')
      }}</Label>
      <Textarea
        :id="editorId"
        :model-value="modelValue"
        :disabled="locked"
        rows="3"
        class="field-sizing-fixed font-mono text-xs"
        @update:model-value="emit('update:modelValue', String($event))"
      />
      <p v-if="!parsed" class="text-[11px] text-muted-foreground">
        {{ t('ai_workflows.canvas.condition_advanced_hint') }}
      </p>
    </div>
    <Button
      type="button"
      size="sm"
      variant="ghost"
      class="h-9 w-full text-[11px] text-muted-foreground"
      :disabled="locked || (advanced && !parsed)"
      @click="advanced = !advanced"
      >{{
        t(
          advanced
            ? 'ai_workflows.canvas.condition_visual'
            : 'ai_workflows.canvas.condition_advanced'
        )
      }}</Button
    >
  </div>
</template>
