<script setup lang="ts">
import { Button } from '@api-starter-kit/ui/button'
import CodeEditor from '@api-starter-kit/ui/common/CodeEditor.vue'
import ConfirmDialog from '@api-starter-kit/ui/common/ConfirmDialog.vue'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@api-starter-kit/ui/dialog'
import { Input } from '@api-starter-kit/ui/input'
import { Label } from '@api-starter-kit/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger } from '@api-starter-kit/ui/select'
import { Textarea } from '@api-starter-kit/ui/textarea'
import { json } from '@codemirror/lang-json'
import { Play, Rocket } from '@lucide/vue'
import type { Node } from '@vue-flow/core'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'

import type { WorkflowInputField } from '../api'
import { type ExpandableNodeField, formatWorkflowJson } from '../composables/workflowGraphUtils'
import type { WorkflowNodeCardData } from './WorkflowNodeCard.vue'

const props = defineProps<{
  expandedEditorNode: Node<WorkflowNodeCardData> | null
  expandedEditorField: ExpandableNodeField
  startInputSchema: WorkflowInputField[]
  runDialogOpen: boolean
  publishDialogOpen: boolean
  publishing: boolean
  leaveConfirmOpen: boolean
  running: boolean
}>()

const emit = defineEmits<{
  closeFieldEditor: []
  updateNodeField: [nodeId: string, field: ExpandableNodeField, value: string]
  'update:runDialogOpen': [value: boolean]
  executeRun: [
    payload: { prompt: string; extraJson: string; customFields: Record<string, unknown> },
  ]
  'update:publishDialogOpen': [value: boolean]
  confirmPublish: [note: string]
  'update:leaveConfirmOpen': [value: boolean]
  confirmLeave: []
}>()

const { t } = useI18n()
const runTestPrompt = ref('')
const runTestExtraJson = ref('')
const customFieldValues = ref<Record<string, string>>({})
const publishNote = ref('')

const expandedFieldIsJson = computed(
  () =>
    props.expandedEditorField === 'argsTemplate' ||
    (props.expandedEditorField === 'template' &&
      props.expandedEditorNode?.data?.outputFormat === 'json')
)
const editorExtensions = computed(() => (expandedFieldIsJson.value ? [json()] : []))

const expandedFieldValue = computed(() => {
  const data = props.expandedEditorNode?.data
  if (!data) return ''
  const raw = data[props.expandedEditorField]
  const value = typeof raw === 'string' ? raw : ''
  return expandedFieldIsJson.value ? formatWorkflowJson(value) : value
})

watch(
  () => props.runDialogOpen,
  (open) => {
    if (!open) return
    const next: Record<string, string> = {}
    for (const f of props.startInputSchema) {
      if (f.key.trim()) {
        next[f.key] = customFieldValues.value[f.key] ?? f.defaultValue ?? ''
      }
    }
    customFieldValues.value = next
  }
)

watch(
  () => props.publishDialogOpen,
  (open) => {
    if (open) publishNote.value = ''
  }
)

function handleRunSubmit() {
  const customFields: Record<string, unknown> = {}
  for (const f of props.startInputSchema) {
    const raw = customFieldValues.value[f.key]
    if (raw === undefined || raw === '') continue
    if (f.type === 'number') {
      const n = Number(raw)
      customFields[f.key] = Number.isNaN(n) ? raw : n
    } else if (f.type === 'boolean') {
      customFields[f.key] = raw === 'true' || raw === '1'
    } else if (f.type === 'json') {
      try {
        customFields[f.key] = JSON.parse(raw)
      } catch {
        toast.error(t('ai_workflows.canvas.validation_custom_json', { field: f.label || f.key }))
        return
      }
    } else {
      customFields[f.key] = raw
    }
  }
  emit('executeRun', {
    prompt: runTestPrompt.value,
    extraJson: runTestExtraJson.value,
    customFields,
  })
}
</script>

<template>
  <!-- Expanded Field Editor Dialog -->
  <Dialog
    :open="Boolean(expandedEditorNode)"
    @update:open="(open) => !open && emit('closeFieldEditor')"
  >
    <DialogContent class="sm:max-w-2xl">
      <DialogHeader>
        <DialogTitle>
          {{ expandedEditorNode?.data?.label ?? t('ai_workflows.canvas.prompt_editor_title') }}
        </DialogTitle>
        <DialogDescription>
          {{
            t(
              expandedFieldIsJson
                ? 'ai_workflows.canvas.json_editor_description'
                : 'ai_workflows.canvas.node_prompt_placeholder'
            )
          }}
        </DialogDescription>
      </DialogHeader>
      <div v-if="expandedEditorNode?.data" class="space-y-3 py-2">
        <div class="flex flex-wrap items-center gap-1.5">
          <span class="text-xs text-muted-foreground">
            {{ t('ai_workflows.canvas.insert_variable') }}:
          </span>
          <button
            v-for="v in expandedEditorNode.data.upstreamVariables ?? ['prompt']"
            :key="v"
            type="button"
            class="rounded-md border bg-muted px-2 py-0.5 font-mono text-xs transition-colors hover:bg-accent"
            @click="
              emit(
                'updateNodeField',
                expandedEditorNode.id,
                expandedEditorField,
                `${expandedFieldValue}{{${v}}}`
              )
            "
          >
            {{ `\{\{${v}\}\}` }}
          </button>
        </div>
        <div class="h-[min(55vh,480px)] overflow-hidden rounded-md border">
          <CodeEditor
            :model-value="expandedFieldValue"
            :extensions="editorExtensions"
            :readonly="running"
            :aria-label="expandedEditorNode.data.label"
            @update:model-value="
              emit('updateNodeField', expandedEditorNode.id, expandedEditorField, String($event))
            "
          />
        </div>
      </div>
      <DialogFooter>
        <Button type="button" @click="emit('closeFieldEditor')">
          {{ t('common.done') }}
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>

  <!-- Run with Test Input Dialog -->
  <Dialog :open="runDialogOpen" @update:open="emit('update:runDialogOpen', $event)">
    <DialogContent class="sm:max-w-lg">
      <DialogHeader>
        <DialogTitle>{{ t('ai_workflows.canvas.run_dialog_title') }}</DialogTitle>
        <DialogDescription>
          {{ t('ai_workflows.canvas.run_dialog_description') }}
        </DialogDescription>
      </DialogHeader>
      <div class="space-y-4 py-2">
        <!-- Dynamic Start Schema Fields -->
        <div v-if="startInputSchema.length > 0" class="space-y-3 rounded-lg border bg-muted/20 p-3">
          <div class="text-xs font-medium text-muted-foreground">
            {{ t('ai_workflows.canvas.custom_inputs_title') }}
          </div>
          <div v-for="field in startInputSchema" :key="field.key" class="space-y-1">
            <Label :for="`wf-custom-${field.key}`" class="text-xs">
              {{ field.label || field.key }}
              <span class="font-mono text-[10px] text-muted-foreground">({{ field.key }})</span>
              <span v-if="field.required" class="text-destructive">*</span>
            </Label>
            <Select
              v-if="field.type === 'boolean'"
              :model-value="customFieldValues[field.key] ?? ''"
              @update:model-value="customFieldValues[field.key] = String($event)"
            >
              <SelectTrigger :id="`wf-custom-${field.key}`" class="h-9 text-xs">
                <span>{{ customFieldValues[field.key] || '-' }}</span>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="true">true</SelectItem>
                <SelectItem value="false">false</SelectItem>
              </SelectContent>
            </Select>
            <Textarea
              v-else-if="field.type === 'json'"
              :id="`wf-custom-${field.key}`"
              :model-value="customFieldValues[field.key] ?? ''"
              rows="3"
              class="font-mono text-xs"
              :placeholder="field.description || '{&quot;key&quot;: &quot;value&quot;}'"
              @update:model-value="customFieldValues[field.key] = String($event)"
            />
            <Input
              v-else
              :id="`wf-custom-${field.key}`"
              :type="field.type === 'number' ? 'number' : 'text'"
              :model-value="customFieldValues[field.key] ?? ''"
              :placeholder="field.description || `输入 ${field.type} 值`"
              @update:model-value="customFieldValues[field.key] = String($event)"
            />
          </div>
        </div>

        <div class="space-y-1.5">
          <Label for="wf-run-prompt">{{ t('ai_workflows.canvas.run_test_prompt') }}</Label>
          <Textarea
            id="wf-run-prompt"
            v-model="runTestPrompt"
            rows="3"
            :placeholder="t('ai_workflows.canvas.run_test_prompt_placeholder')"
          />
        </div>
        <div class="space-y-1.5">
          <Label for="wf-run-extra">{{ t('ai_workflows.canvas.run_test_extra_json') }}</Label>
          <Textarea
            id="wf-run-extra"
            v-model="runTestExtraJson"
            rows="2"
            class="font-mono text-xs"
            placeholder='{"status": "ok"}'
          />
        </div>
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" @click="emit('update:runDialogOpen', false)">
          {{ t('common.cancel') }}
        </Button>
        <Button type="button" :disabled="running" @click="handleRunSubmit">
          <Play class="mr-1.5 size-4" />
          {{ t('ai_workflows.canvas.run_execute') }}
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>

  <!-- Publish Snapshot Dialog -->
  <Dialog :open="publishDialogOpen" @update:open="emit('update:publishDialogOpen', $event)">
    <DialogContent class="sm:max-w-md">
      <DialogHeader>
        <DialogTitle>{{ t('ai_workflows.canvas.publish_dialog_title') }}</DialogTitle>
        <DialogDescription>
          {{ t('ai_workflows.canvas.publish_dialog_description') }}
        </DialogDescription>
      </DialogHeader>
      <div class="space-y-2 py-2">
        <Label for="wf-publish-note">{{ t('ai_workflows.canvas.publish_note_label') }}</Label>
        <Textarea
          id="wf-publish-note"
          v-model="publishNote"
          rows="3"
          :placeholder="t('ai_workflows.canvas.publish_note_placeholder')"
        />
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" @click="emit('update:publishDialogOpen', false)">
          {{ t('common.cancel') }}
        </Button>
        <Button type="button" :disabled="publishing" @click="emit('confirmPublish', publishNote)">
          <Rocket class="mr-1.5 size-4" />
          {{ t('ai_workflows.canvas.publish_confirm') }}
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>

  <!-- Unsaved Changes Confirm Dialog -->
  <ConfirmDialog
    :open="leaveConfirmOpen"
    :title="t('ai_workflows.canvas.unsaved_leave_title')"
    :description="t('ai_workflows.canvas.unsaved_leave_confirm')"
    :confirm-label="t('ai_workflows.canvas.unsaved_leave_action')"
    @update:open="emit('update:leaveConfirmOpen', $event)"
    @confirm="emit('confirmLeave')"
  />
</template>
