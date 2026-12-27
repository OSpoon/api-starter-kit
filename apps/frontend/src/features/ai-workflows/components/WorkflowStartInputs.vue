<script setup lang="ts">
import { Button } from '@api-starter-kit/ui/button'
import { Checkbox } from '@api-starter-kit/ui/checkbox'
import { FormControl, FormField, FormItem, FormLabel, FormMessage } from '@api-starter-kit/ui/form'
import { Input } from '@api-starter-kit/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@api-starter-kit/ui/select'
import { Plus, X } from '@lucide/vue'
import { toTypedSchema } from '@vee-validate/zod'
import { useFieldArray, useForm } from 'vee-validate'
import { computed, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import type { WorkflowInputField } from '../api'
import { workflowInputsSchema } from '../composables/workflowNodeForms'

const props = defineProps<{ modelValue: WorkflowInputField[]; locked?: boolean }>()
const emit = defineEmits<{
  'update:modelValue': [fields: WorkflowInputField[]]
  validation: [valid: boolean]
}>()
const { t } = useI18n()
const form = useForm({
  validationSchema: computed(() => toTypedSchema(workflowInputsSchema(t))),
  initialValues: { fields: props.modelValue.map((field) => ({ ...field })) },
})
const { fields, push, remove } = useFieldArray<WorkflowInputField>('fields')
const fieldsSignature = (value: readonly WorkflowInputField[] = []) =>
  JSON.stringify(
    value.map(({ key, label, type, required, defaultValue, description }) => [
      key,
      label,
      type,
      required,
      defaultValue,
      description,
    ])
  )
watch(
  () => props.modelValue,
  (value) => {
    if (fieldsSignature(value) !== fieldsSignature(form.values.fields))
      form.resetForm({ values: { fields: value.map((field) => ({ ...field })) } })
  },
  { deep: true }
)
watch(
  () => form.values.fields,
  (value) => {
    if (value && fieldsSignature(value) !== fieldsSignature(props.modelValue))
      emit(
        'update:modelValue',
        value.map((field) => ({ ...field }))
      )
  },
  { deep: true }
)
watch(
  () => form.meta.value.valid,
  (valid) => emit('validation', valid),
  { immediate: true }
)
function addField() {
  if (props.locked) return
  let index = fields.value.length + 1
  while (form.values.fields?.some((field) => field.key === `param${index}`)) index++
  push({
    key: `param${index}`,
    label: t('ai_workflows.canvas.start_schema_label'),
    type: 'string',
    required: false,
  })
}
</script>

<template>
  <div class="space-y-2">
    <div class="flex items-center justify-between gap-2">
      <span class="text-xs text-muted-foreground">{{
        t('ai_workflows.canvas.start_schema_title')
      }}</span>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        class="h-9 px-1.5 text-xs"
        :disabled="locked"
        @click="addField"
      >
        <Plus class="size-3" />{{ t('ai_workflows.canvas.start_schema_add') }}
      </Button>
    </div>
    <p v-if="!fields.length" class="text-xs text-muted-foreground">
      {{ t('ai_workflows.canvas.start_schema_empty') }}
    </p>
    <div
      v-for="(field, index) in fields"
      :key="field.key"
      class="space-y-2 rounded-md border bg-muted/20 p-2"
    >
      <div
        class="grid min-w-0 grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)_auto] items-start gap-2"
      >
        <FormField
          v-slot="{ componentField }"
          :name="`fields[${index}].key`"
          :validate-on-blur="false"
        >
          <FormItem class="min-w-0 gap-1">
            <FormLabel class="text-[11px]">{{ t('ai_workflows.canvas.input_key') }}</FormLabel>
            <FormControl
              ><Input
                v-bind="componentField"
                class="h-9 w-full min-w-0 font-mono text-xs"
                :disabled="locked"
            /></FormControl>
            <FormMessage class="text-[10px]" />
          </FormItem>
        </FormField>
        <FormField
          v-slot="{ componentField }"
          :name="`fields[${index}].label`"
          :validate-on-blur="false"
        >
          <FormItem class="min-w-0 gap-1">
            <FormLabel class="text-[11px]">{{
              t('ai_workflows.canvas.start_schema_label')
            }}</FormLabel>
            <FormControl
              ><Input v-bind="componentField" class="h-9 w-full min-w-0 text-xs" :disabled="locked"
            /></FormControl>
            <FormMessage class="text-[10px]" />
          </FormItem>
        </FormField>
        <FormField
          v-slot="{ componentField }"
          :name="`fields[${index}].type`"
          :validate-on-blur="false"
        >
          <FormItem class="min-w-0 gap-1">
            <FormLabel class="text-[11px]">{{ t('ai_workflows.canvas.input_type') }}</FormLabel>
            <Select v-bind="componentField" :disabled="locked">
              <FormControl
                ><SelectTrigger class="h-9 w-full min-w-0 text-xs"><SelectValue /></SelectTrigger
              ></FormControl>
              <SelectContent>
                <SelectItem value="string">{{ t('ai_workflows.canvas.type_string') }}</SelectItem>
                <SelectItem value="number">{{ t('ai_workflows.canvas.type_number') }}</SelectItem>
                <SelectItem value="boolean">{{ t('ai_workflows.canvas.type_boolean') }}</SelectItem>
                <SelectItem value="json">JSON</SelectItem>
              </SelectContent>
            </Select>
            <FormMessage />
          </FormItem>
        </FormField>
        <Button
          type="button"
          size="icon"
          variant="ghost"
          class="mt-5 size-7 text-muted-foreground"
          :disabled="locked"
          :title="t('ai_workflows.canvas.start_schema_remove')"
          :aria-label="t('ai_workflows.canvas.start_schema_remove')"
          @click="remove(index)"
        >
          <X class="size-3.5" />
        </Button>
      </div>
      <div class="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-3">
        <FormField
          v-slot="{ componentField }"
          :name="`fields[${index}].defaultValue`"
          :validate-on-blur="false"
        >
          <FormItem class="gap-1">
            <FormLabel class="text-[11px]">{{
              t('ai_workflows.canvas.start_schema_default')
            }}</FormLabel>
            <FormControl
              ><Input
                v-bind="componentField"
                class="h-9 w-full font-mono text-xs"
                :disabled="locked"
            /></FormControl>
            <FormMessage />
          </FormItem>
        </FormField>
        <FormField
          v-slot="{ value, handleChange }"
          :name="`fields[${index}].required`"
          :validate-on-blur="false"
        >
          <FormItem class="flex h-7 items-center gap-1.5 space-y-0">
            <FormControl
              ><Checkbox
                :model-value="Boolean(value)"
                :disabled="locked"
                @update:model-value="handleChange($event === true)"
            /></FormControl>
            <FormLabel class="text-[11px]">{{
              t('ai_workflows.canvas.start_schema_required')
            }}</FormLabel>
            <FormMessage />
          </FormItem>
        </FormField>
      </div>
    </div>
  </div>
</template>
