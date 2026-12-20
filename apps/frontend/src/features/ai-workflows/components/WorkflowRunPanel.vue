<script setup lang="ts">
import { Badge } from '@api-starter-kit/ui/badge'
import { Button } from '@api-starter-kit/ui/button'
import { Input } from '@api-starter-kit/ui/input'
import { Check, Loader2, X } from '@lucide/vue'
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'

import type { AiWorkflowRunItem } from '../api'
import type { LiveTraceStep } from '../composables/useWorkflowExecution'

defineProps<{
  runs: AiWorkflowRunItem[]
  activeRun: AiWorkflowRunItem | null
  running: boolean
  liveTrace: LiveTraceStep[]
  open: boolean
  inspectedNodeId: string | null
  inspectedTrace: AiWorkflowRunItem['trace'][number] | null
  pendingConfirmationPrompt: string | null
}>()

const emit = defineEmits<{
  'update:open': [value: boolean]
  selectRun: [runId: number]
  selectNode: [nodeId: string]
  resume: [approved: boolean, comment?: string]
}>()

const { t } = useI18n()
const approvalComment = ref('')

function formatRunStatus(status: AiWorkflowRunItem['status']) {
  if (status === 'waiting_confirmation') return t('ai_workflows.canvas.status_waiting_confirmation')
  if (status === 'completed') return t('ai_workflows.canvas.status_completed')
  if (status === 'failed') return t('ai_workflows.canvas.status_failed')
  if (status === 'cancelled') return t('ai_workflows.canvas.status_cancelled')
  if (status === 'expired') return t('ai_workflows.canvas.status_expired')
  return t('ai_workflows.canvas.status_running')
}

function submitDecision(approved: boolean) {
  emit('resume', approved, approvalComment.value)
  approvalComment.value = ''
}
</script>

<template>
  <div v-if="activeRun || running" class="absolute top-3 right-3 z-10 w-80">
    <div class="rounded-xl border bg-card/95 p-3 shadow-md backdrop-blur">
      <button
        type="button"
        class="flex w-full items-center justify-between text-left"
        @click="emit('update:open', !open)"
      >
        <span class="text-xs font-semibold">
          {{
            running
              ? t('ai_workflows.canvas.run_history')
              : `${t('ai_workflows.canvas.run_history')} #${activeRun?.id ?? ''}`
          }}
        </span>
        <Badge
          :variant="
            !running && (activeRun?.status === 'failed' || activeRun?.status === 'cancelled')
              ? 'destructive'
              : 'default'
          "
        >
          {{
            running
              ? t('ai_workflows.canvas.status_running')
              : activeRun
                ? formatRunStatus(activeRun.status)
                : ''
          }}
        </Badge>
      </button>

      <div v-if="running" class="mt-2.5 space-y-1 border-t pt-2.5">
        <div
          v-for="(step, idx) in liveTrace"
          :key="`${step.nodeId}-${idx}`"
          class="flex items-center justify-between rounded-md px-2 py-1 text-[11px]"
          :class="step.status === 'running' ? 'bg-primary/10 font-medium text-primary' : ''"
        >
          <span class="flex items-center gap-1.5 truncate">
            <Loader2 v-if="step.status === 'running'" class="size-3 shrink-0 animate-spin" />
            <span class="truncate">{{ step.label }}</span>
          </span>
          <span class="shrink-0 text-muted-foreground">
            {{
              step.status === 'running'
                ? '运行中...'
                : step.durationMs !== undefined
                  ? `${step.durationMs}ms`
                  : step.status
            }}
          </span>
        </div>
      </div>

      <div
        v-else-if="activeRun && (open || activeRun.status === 'waiting_confirmation')"
        class="mt-2.5 space-y-2.5 border-t pt-2.5"
      >
        <div v-if="runs.length > 1" class="flex flex-wrap gap-1">
          <button
            v-for="r in runs.slice(0, 6)"
            :key="r.id"
            type="button"
            class="rounded-md border px-2 py-0.5 text-[11px] transition-colors"
            :class="
              r.id === activeRun.id
                ? 'border-foreground bg-foreground text-background'
                : 'border-border bg-background hover:bg-muted'
            "
            @click="emit('selectRun', r.id)"
          >
            #{{ r.id }}
          </button>
        </div>

        <div
          v-if="activeRun.totalTokens > 0 || activeRun.durationMs !== null"
          class="flex items-center justify-between rounded-md bg-muted/40 px-2 py-1 text-[11px] text-muted-foreground"
        >
          <span v-if="activeRun.durationMs !== null">
            {{ t('ai_workflows.canvas.run_duration', { ms: activeRun.durationMs }) }}
          </span>
          <span v-if="activeRun.totalTokens > 0">
            {{ t('ai_workflows.canvas.run_tokens', { count: activeRun.totalTokens }) }}
          </span>
        </div>

        <div
          v-if="activeRun.status === 'waiting_confirmation'"
          class="space-y-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-2.5"
        >
          <p class="text-xs text-foreground">{{ pendingConfirmationPrompt }}</p>
          <Input
            v-model="approvalComment"
            class="h-7 bg-background text-xs"
            :placeholder="t('ai_workflows.canvas.approval_comment_placeholder')"
          />
          <div class="flex gap-2">
            <Button size="sm" class="flex-1" @click="submitDecision(true)">
              <Check class="mr-1 size-3.5" />
              {{ t('ai_workflows.canvas.approve_continue') }}
            </Button>
            <Button size="sm" variant="destructive" class="flex-1" @click="submitDecision(false)">
              <X class="mr-1 size-3.5" />
              {{ t('ai_workflows.canvas.reject') }}
            </Button>
          </div>
        </div>

        <div v-if="activeRun.trace.length > 0" class="space-y-1">
          <button
            v-for="(step, idx) in activeRun.trace"
            :key="`${step.nodeId}-${idx}`"
            type="button"
            class="flex w-full items-center justify-between rounded-md px-2 py-1 text-left text-[11px] transition-colors hover:bg-muted"
            :class="inspectedNodeId === step.nodeId ? 'bg-muted font-medium' : ''"
            @click="emit('selectNode', step.nodeId)"
          >
            <span class="truncate">{{ step.label }}</span>
            <span class="shrink-0 text-muted-foreground">
              {{ step.durationMs !== undefined ? `${step.durationMs}ms` : step.status }}
            </span>
          </button>
        </div>

        <div v-if="inspectedTrace" class="space-y-1.5 rounded-lg border bg-muted/40 p-2 text-xs">
          <div class="flex items-center justify-between font-medium">
            <span>{{ inspectedTrace.label }}</span>
            <span
              v-if="inspectedTrace.durationMs !== undefined"
              class="text-[11px] text-muted-foreground"
            >
              {{ inspectedTrace.durationMs }} ms
            </span>
          </div>
          <div v-if="inspectedTrace.input !== undefined">
            <div class="text-[10px] text-muted-foreground">
              {{ t('ai_workflows.canvas.node_input') }}
            </div>
            <pre class="max-h-24 overflow-auto rounded bg-background p-1.5 font-mono text-[10px]">{{
              JSON.stringify(inspectedTrace.input, null, 2)
            }}</pre>
          </div>
          <div v-if="inspectedTrace.output !== undefined">
            <div class="text-[10px] text-muted-foreground">
              {{ t('ai_workflows.canvas.node_output') }}
            </div>
            <pre class="max-h-28 overflow-auto rounded bg-background p-1.5 font-mono text-[10px]">{{
              typeof inspectedTrace.output === 'string'
                ? inspectedTrace.output
                : JSON.stringify(inspectedTrace.output, null, 2)
            }}</pre>
          </div>
        </div>

        <div
          v-if="activeRun.output"
          class="max-h-28 overflow-y-auto rounded-md bg-muted p-2 text-xs"
        >
          {{ activeRun.output }}
        </div>
        <div
          v-if="activeRun.error"
          class="max-h-28 overflow-y-auto rounded-md bg-destructive/10 p-2 text-xs text-destructive"
        >
          {{ activeRun.error }}
        </div>
      </div>
    </div>
  </div>
</template>
