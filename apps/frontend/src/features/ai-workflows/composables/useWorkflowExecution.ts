import { useAuthStore } from '@api-starter-kit/api-client/stores/auth'
import type { Edge, Node } from '@vue-flow/core'
import { useIntervalFn } from '@vueuse/core'
import { computed, type Ref, ref, type ShallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'

import type { WorkflowNodeCardData } from '@/features/ai-workflows/components/WorkflowNodeCard.vue'

import {
  type AiWorkflowItem,
  type AiWorkflowRunItem,
  cancelAiWorkflowRun,
  listAiWorkflowRuns,
  resumeAiWorkflowRun,
  runAiWorkflowStream,
} from '../api'

export type LiveTraceStep = {
  nodeId: string
  label: string
  status: string
  durationMs?: number
}

export type UseWorkflowExecutionOptions = {
  workflowId: Ref<number>
  workflow: Ref<AiWorkflowItem | null>
  nodes: ShallowRef<Node<WorkflowNodeCardData>[]>
  edges: ShallowRef<Edge[]>
  onSaveBeforeRun: () => Promise<void>
  onCloseContextMenu: () => void
}

export function useWorkflowExecution(options: UseWorkflowExecutionOptions) {
  const { t } = useI18n()
  const auth = useAuthStore()

  const runs = ref<AiWorkflowRunItem[]>([])
  const activeRunId = ref<number | null>(null)
  const inspectedNodeId = ref<string | null>(null)
  const running = ref(false)
  const runningRunId = ref<number | null>(null)
  const cancelling = ref(false)
  const runningNodeLabel = ref<string | null>(null)
  const liveTrace = ref<LiveTraceStep[]>([])
  const runPanelOpen = ref(false)

  const activeRun = computed(
    () => runs.value.find((r) => r.id === activeRunId.value) ?? runs.value[0] ?? null
  )

  const inspectedTrace = computed(() => {
    if (!inspectedNodeId.value || !activeRun.value) return null
    const entries = activeRun.value.trace.filter((entry) => entry.nodeId === inspectedNodeId.value)
    return entries[entries.length - 1] ?? null
  })

  const pendingConfirmationPrompt = computed(() => {
    if (activeRun.value?.status !== 'waiting_confirmation' || !activeRun.value.currentNodeId) {
      return null
    }
    const node = options.nodes.value.find((n) => n.id === activeRun.value?.currentNodeId)
    return node?.data?.prompt || '请确认是否继续执行下游节点'
  })

  function getNodeRunStatus(
    nodeId: string
  ): 'running' | 'completed' | 'suspended' | 'failed' | null {
    const run = activeRun.value
    if (!run) return null
    if (run.status === 'running' && run.currentNodeId === nodeId) return 'running'
    const entries = run.trace.filter((entry) => entry.nodeId === nodeId)
    const last = entries[entries.length - 1]
    if (!last) return null
    if (last.status === 'completed' || last.status === 'suspended' || last.status === 'failed') {
      return last.status
    }
    return null
  }

  function syncNodeRunStatuses() {
    options.nodes.value = options.nodes.value.map((node) => {
      if (!node.data) return node
      return {
        ...node,
        data: {
          ...node.data,
          runStatus: getNodeRunStatus(node.id),
        },
      }
    })
  }

  function setRuns(runList: AiWorkflowRunItem[]) {
    runs.value = runList
    activeRunId.value = runList[0]?.id ?? null
  }

  function selectRun(runId: number) {
    activeRunId.value = runId
    inspectedNodeId.value = null
    syncNodeRunStatuses()
  }

  function handleInspectTrace(nodeId: string) {
    inspectedNodeId.value = nodeId
    runPanelOpen.value = true
  }

  async function executeRunWithInput(
    payload: { prompt: string; extraJson: string; customFields?: Record<string, unknown> },
    onAccepted?: () => void
  ) {
    if (!options.workflow.value) return false
    let extraInput: Record<string, unknown> = {}
    if (payload.extraJson.trim()) {
      try {
        extraInput = JSON.parse(payload.extraJson) as Record<string, unknown>
      } catch {
        toast.error(t('ai_workflows.canvas.validation_tool_args_json'))
        return false
      }
    }

    onAccepted?.()

    const inputPayload: Record<string, unknown> = {
      ...extraInput,
      ...(payload.customFields ?? {}),
      ...(payload.prompt.trim() ? { prompt: payload.prompt.trim() } : {}),
    }

    running.value = true
    runningRunId.value = null
    cancelling.value = false
    runPanelOpen.value = true
    options.onCloseContextMenu()
    runningNodeLabel.value = null
    liveTrace.value = []
    inspectedNodeId.value = null

    options.nodes.value = options.nodes.value.map((n) => ({
      ...n,
      data: n.data ? { ...n.data, runStatus: null, locked: true } : n.data,
    }))
    options.edges.value = options.edges.value.map((edge) => ({ ...edge, animated: false }))

    try {
      await options.onSaveBeforeRun()
      const createdRun = await runAiWorkflowStream(
        auth.token,
        options.workflow.value.id,
        inputPayload,
        (evt) => {
          if (evt.type === 'run_started') {
            runningRunId.value = evt.runId
          } else if (evt.type === 'node_start') {
            runningNodeLabel.value = evt.label
            liveTrace.value = [
              ...liveTrace.value,
              { nodeId: evt.nodeId, label: evt.label, status: 'running' },
            ]
            options.nodes.value = options.nodes.value.map((n) =>
              n.id === evt.nodeId && n.data
                ? { ...n, data: { ...n.data, runStatus: 'running' } }
                : n
            )
            options.edges.value = options.edges.value.map((e) => ({
              ...e,
              animated: e.target === evt.nodeId,
            }))
          } else if (evt.type === 'node_done') {
            liveTrace.value = liveTrace.value.map((step) =>
              step.nodeId === evt.nodeId && step.status === 'running'
                ? { ...step, status: evt.status, durationMs: evt.durationMs }
                : step
            )
            options.nodes.value = options.nodes.value.map((n) =>
              n.id === evt.nodeId && n.data
                ? { ...n, data: { ...n.data, runStatus: evt.status } }
                : n
            )
          }
        }
      )
      runs.value = await listAiWorkflowRuns(auth.token, options.workflow.value.id)
      if (createdRun) activeRunId.value = createdRun.id
      inspectedNodeId.value = null
      syncNodeRunStatuses()
      runPanelOpen.value = true
      toast.success(
        createdRun?.status === 'waiting_confirmation'
          ? t('ai_workflows.canvas.approve_continue')
          : t('ai_workflows.run_started')
      )
      return true
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t('ai_workflows.action_failed'))
      return false
    } finally {
      running.value = false
      runningRunId.value = null
      cancelling.value = false
      runningNodeLabel.value = null
      options.nodes.value = options.nodes.value.map((n) => ({
        ...n,
        data: n.data ? { ...n.data, locked: false } : n.data,
      }))
      options.edges.value = options.edges.value.map((edge) => ({ ...edge, animated: false }))
    }
  }

  async function handleCancelRun() {
    if (!runningRunId.value || cancelling.value) return
    cancelling.value = true
    try {
      await cancelAiWorkflowRun(auth.token, runningRunId.value)
      toast.info(t('ai_workflows.canvas.cancel_sent'))
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t('ai_workflows.action_failed'))
    }
  }

  async function handleResume(
    approved: boolean,
    comment?: string,
    overrideVariables?: Record<string, unknown>
  ) {
    if (!activeRun.value) return
    try {
      const updated = await resumeAiWorkflowRun(
        auth.token,
        activeRun.value.id,
        approved,
        comment,
        overrideVariables
      )
      runs.value = await listAiWorkflowRuns(auth.token, options.workflowId.value)
      activeRunId.value = updated.id
      syncNodeRunStatuses()
      toast.success(t('ai_workflows.run_resumed'))
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t('ai_workflows.action_failed'))
    }
  }

  const { pause: pauseRunPolling, resume: resumeRunPolling } = useIntervalFn(
    async () => {
      if (running.value || !options.workflowId.value) return
      try {
        const latestRuns = await listAiWorkflowRuns(auth.token, options.workflowId.value)
        runs.value = latestRuns
        syncNodeRunStatuses()
      } catch {
        // ignore transient polling errors
      }
    },
    3000,
    { immediate: false }
  )

  watch(
    () => !running.value && activeRun.value?.status === 'running',
    (shouldPoll) => {
      if (shouldPoll) resumeRunPolling()
      else pauseRunPolling()
    },
    { immediate: true }
  )

  return {
    runs,
    activeRunId,
    activeRun,
    inspectedNodeId,
    inspectedTrace,
    pendingConfirmationPrompt,
    running,
    runningRunId,
    cancelling,
    runningNodeLabel,
    liveTrace,
    runPanelOpen,
    setRuns,
    getNodeRunStatus,
    syncNodeRunStatuses,
    selectRun,
    handleInspectTrace,
    executeRunWithInput,
    handleCancelRun,
    handleResume,
  }
}
