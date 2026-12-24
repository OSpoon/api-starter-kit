import {
  ApiError,
  apiRequestCredentials,
  apiRequestHeaders,
  apiUrl,
  notifyUnauthorized,
} from '@api-starter-kit/api-client/api'
import { readItem } from '@api-starter-kit/api-client/api-types'
import { readSseEvents } from '@api-starter-kit/api-client/sse'
import { tuyau, tuyauAuthHeaders, unwrapTuyau } from '@api-starter-kit/api-client/tuyau'

export type WorkflowNodeType =
  | 'start'
  | 'llm'
  | 'tool'
  | 'transform'
  | 'condition'
  | 'loop'
  | 'fail'
  | 'confirm'
  | 'end'

export interface WorkflowInputField {
  key: string
  label: string
  type: 'string' | 'number' | 'boolean' | 'json'
  required?: boolean
  defaultValue?: string
  description?: string
}

export interface WorkflowNode {
  id: string
  type: WorkflowNodeType
  label?: string
  position: { x: number; y: number }
  data: Record<string, unknown>
}

export interface WorkflowEdge {
  id: string
  source: string
  target: string
  sourceHandle?: string | null
  targetHandle?: string | null
  label?: string
  condition?: string
}

export interface WorkflowGraph {
  nodes: WorkflowNode[]
  edges: WorkflowEdge[]
  viewport?: { x: number; y: number; zoom: number }
}

export interface AiWorkflowMetrics {
  totalRuns: number
  successRate: number | null
  avgDurationMs: number | null
  lastRunStatus: string | null
  lastRunAt: string | null
}

export interface AiWorkflowItem {
  id: number
  userId: number | null
  isBuiltin: boolean
  code: string
  name: string
  description: string | null
  status: 'enabled' | 'disabled'
  version: number
  publishedVersion: number | null
  publishedAt: string | null
  hasUnpublishedChanges: boolean
  graph: WorkflowGraph
  metrics?: AiWorkflowMetrics
  createdAt: string
  updatedAt: string
}

export interface AiWorkflowVersionItem {
  id: number
  workflowId: number
  version: number
  note: string | null
  createdBy: number | null
  createdAt: string
}

export interface AiWorkflowRunItem {
  id: number
  workflowId: number | null
  workflowName: string
  workflowVersion: number | null
  status: 'running' | 'waiting_confirmation' | 'completed' | 'failed' | 'cancelled' | 'expired'
  currentNodeId: string | null
  input: Record<string, unknown>
  trace: Array<{
    nodeId: string
    nodeType: string
    label: string
    status: string
    durationMs?: number
    input?: unknown
    output?: unknown
    error?: string
    retries?: number
    usage?: { promptTokens: number; completionTokens: number; totalTokens: number }
  }>
  output: string | null
  error: string | null
  promptTokens: number
  completionTokens: number
  totalTokens: number
  durationMs: number | null
  startedAt: string
  completedAt: string | null
}

export async function listAiWorkflows(
  token: string | null,
  params?: { page?: number; limit?: number; status?: string; name?: string }
) {
  const query: Record<string, string | number> = {}
  if (params?.page) query.page = params.page
  if (params?.limit) query.limit = params.limit
  if (params?.status) query.status = params.status
  if (params?.name?.trim()) query.name = params.name.trim()
  const res = await unwrapTuyau(
    tuyau.api.aiWorkflows.index({ query, headers: tuyauAuthHeaders(token) })
  )
  return readItem(
    res as unknown as {
      data: {
        items: AiWorkflowItem[]
        meta: { total: number; currentPage: number; perPage: number }
      }
    }
  )
}

export async function getAiWorkflow(token: string | null, id: number) {
  const res = await unwrapTuyau(
    tuyau.api.aiWorkflows.show({ params: { id }, headers: tuyauAuthHeaders(token) })
  )
  return readItem(res as unknown as { data: AiWorkflowItem })
}

export async function createAiWorkflow(
  token: string | null,
  payload: {
    code: string
    name: string
    description?: string | null
    status?: 'enabled' | 'disabled'
    graph?: WorkflowGraph
  }
) {
  const res = await unwrapTuyau(
    tuyau.api.aiWorkflows.store({
      body: payload as Parameters<typeof tuyau.api.aiWorkflows.store>[0]['body'],
      headers: tuyauAuthHeaders(token),
    })
  )
  return readItem(res as unknown as { data: AiWorkflowItem })
}

export async function updateAiWorkflow(
  token: string | null,
  id: number,
  payload: {
    name?: string
    description?: string | null
    status?: 'enabled' | 'disabled'
    graph?: WorkflowGraph
  }
) {
  const res = await unwrapTuyau(
    tuyau.api.aiWorkflows.update({
      params: { id },
      body: payload as Parameters<typeof tuyau.api.aiWorkflows.update>[0]['body'],
      headers: tuyauAuthHeaders(token),
    })
  )
  return readItem(res as unknown as { data: AiWorkflowItem })
}

export async function publishAiWorkflow(token: string | null, id: number, note?: string) {
  const res = await unwrapTuyau(
    tuyau.api.aiWorkflows.publish({
      params: { id },
      body: note?.trim() ? { note: note.trim() } : {},
      headers: tuyauAuthHeaders(token),
    })
  )
  return readItem(res as unknown as { data: AiWorkflowItem })
}

export async function listAiWorkflowVersions(token: string | null, id: number) {
  const res = await unwrapTuyau(
    tuyau.api.aiWorkflows.versions({ params: { id }, headers: tuyauAuthHeaders(token) })
  )
  return readItem(res as unknown as { data: { items: AiWorkflowVersionItem[] } }).items
}

export async function rollbackAiWorkflow(
  token: string | null,
  id: number,
  version: number,
  publish = false
) {
  const res = await unwrapTuyau(
    tuyau.api.aiWorkflows.rollback({
      params: { id },
      body: { version, publish },
      headers: tuyauAuthHeaders(token),
    })
  )
  return readItem(res as unknown as { data: AiWorkflowItem })
}

export async function deleteAiWorkflow(token: string | null, id: number) {
  await unwrapTuyau(
    tuyau.api.aiWorkflows.destroy({ params: { id }, headers: tuyauAuthHeaders(token) })
  )
}

export async function runAiWorkflow(
  token: string | null,
  id: number,
  input: Record<string, unknown> = {}
) {
  const res = await unwrapTuyau(
    tuyau.api.aiWorkflows.run({
      params: { id },
      body: { input },
      headers: tuyauAuthHeaders(token),
    })
  )
  return readItem(res as unknown as { data: AiWorkflowRunItem })
}

export type WorkflowStreamEvent =
  | { type: 'run_started'; runId: number }
  | { type: 'node_start'; nodeId: string; label: string }
  | {
      type: 'node_done'
      nodeId: string
      label: string
      status: 'completed' | 'suspended' | 'failed'
      durationMs?: number
    }
  | { type: 'done'; run: AiWorkflowRunItem }

export async function runAiWorkflowStream(
  token: string | null,
  id: number,
  input: Record<string, unknown>,
  onEvent: (event: WorkflowStreamEvent) => void
): Promise<AiWorkflowRunItem | null> {
  const path = `/api/v1/system/ai-workflows/${id}/run?stream=1`
  const headers = apiRequestHeaders(path, {
    Accept: 'text/event-stream',
    'Content-Type': 'application/json',
  })
  if (token) {
    headers.set('Authorization', `Bearer ${token}`)
  }

  const response = await fetch(apiUrl(path), {
    method: 'POST',
    credentials: apiRequestCredentials(path),
    headers,
    body: JSON.stringify({ input }),
  })

  if (!response.ok || !response.body) {
    if (response.status === 401) {
      notifyUnauthorized(path, token)
    }
    const payload = (await response.json().catch(() => null)) as {
      message?: string
      errors?: Array<{ message?: string }>
    } | null
    throw new ApiError(
      payload?.errors?.[0]?.message ?? payload?.message ?? '工作流运行失败',
      response.status
    )
  }

  let finalRun: AiWorkflowRunItem | null = null
  await readSseEvents(response.body, (event, data) => {
    try {
      const parsed = JSON.parse(data) as Record<string, unknown>
      if (event === 'run_started') {
        const runId = Number(parsed.runId)
        if (Number.isSafeInteger(runId) && runId > 0) {
          onEvent({ type: 'run_started', runId })
        }
      } else if (event === 'node_start') {
        onEvent({
          type: 'node_start',
          nodeId: String(parsed.nodeId ?? ''),
          label: String(parsed.label ?? ''),
        })
      } else if (event === 'node_done') {
        onEvent({
          type: 'node_done',
          nodeId: String(parsed.nodeId ?? ''),
          label: String(parsed.label ?? ''),
          status: (parsed.status as 'completed' | 'suspended' | 'failed') ?? 'completed',
          durationMs: typeof parsed.durationMs === 'number' ? parsed.durationMs : undefined,
        })
      } else if (event === 'done') {
        finalRun = parsed as unknown as AiWorkflowRunItem
        onEvent({ type: 'done', run: finalRun })
      }
    } catch {
      // ignore malformed chunk
    }
  })

  return finalRun
}

export async function cancelAiWorkflowRun(token: string | null, runId: number) {
  await unwrapTuyau(
    tuyau.api.aiWorkflows.cancelRun({ params: { runId }, headers: tuyauAuthHeaders(token) })
  )
}

export async function listAiWorkflowRuns(token: string | null, id: number) {
  const res = await unwrapTuyau(
    tuyau.api.aiWorkflows.runs({ params: { id }, headers: tuyauAuthHeaders(token) })
  )
  return readItem(res as unknown as { data: { items: AiWorkflowRunItem[] } }).items
}

export interface WorkflowToolOption {
  name: string
  label: string
  description: string
  parameters?: Record<string, unknown>
}

export async function listWorkflowTools(token: string | null) {
  const res = await unwrapTuyau(tuyau.api.aiWorkflows.tools({ headers: tuyauAuthHeaders(token) }))
  return readItem(res as unknown as { data: { items: WorkflowToolOption[] } }).items
}

export async function resumeAiWorkflowRun(
  token: string | null,
  runId: number,
  approved: boolean,
  comment?: string,
  overrideVariables?: Record<string, unknown>
) {
  const res = await unwrapTuyau(
    tuyau.api.aiWorkflows.resumeRun({
      params: { runId },
      body: {
        approved,
        ...(comment?.trim() ? { comment: comment.trim() } : {}),
        ...(overrideVariables && Object.keys(overrideVariables).length > 0
          ? { overrideVariables }
          : {}),
      },
      headers: tuyauAuthHeaders(token),
    })
  )
  return readItem(res as unknown as { data: AiWorkflowRunItem })
}
