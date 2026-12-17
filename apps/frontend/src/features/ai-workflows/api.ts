import { ApiError, apiRequest, apiRequestCredentials, apiRequestHeaders, apiUrl } from '@/lib/api'
import { readSseEvents } from '@/lib/sse'

export type WorkflowNodeType =
  | 'start'
  | 'llm'
  | 'tool'
  | 'transform'
  | 'condition'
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
  userId: number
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

function authOptions(token: string | null) {
  return token ? { token } : {}
}

export async function listAiWorkflows(
  token: string | null,
  params?: { page?: number; limit?: number; status?: string; name?: string }
) {
  const query = new URLSearchParams()
  if (params?.page) query.set('page', String(params.page))
  if (params?.limit) query.set('limit', String(params.limit))
  if (params?.status) query.set('status', params.status)
  if (params?.name?.trim()) query.set('name', params.name.trim())
  const qs = query.toString()
  const res = await apiRequest<{
    data: { items: AiWorkflowItem[]; meta: { total: number; currentPage: number; perPage: number } }
  }>(`/api/v1/system/ai-workflows${qs ? `?${qs}` : ''}`, authOptions(token))
  return res.data
}

export async function getAiWorkflow(token: string | null, id: number) {
  const res = await apiRequest<{ data: AiWorkflowItem }>(
    `/api/v1/system/ai-workflows/${id}`,
    authOptions(token)
  )
  return res.data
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
  const res = await apiRequest<{ data: AiWorkflowItem }>('/api/v1/system/ai-workflows', {
    ...authOptions(token),
    method: 'POST',
    body: JSON.stringify(payload),
  })
  return res.data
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
  const res = await apiRequest<{ data: AiWorkflowItem }>(`/api/v1/system/ai-workflows/${id}`, {
    ...authOptions(token),
    method: 'PUT',
    body: JSON.stringify(payload),
  })
  return res.data
}

export async function publishAiWorkflow(token: string | null, id: number, note?: string) {
  const res = await apiRequest<{ data: AiWorkflowItem }>(
    `/api/v1/system/ai-workflows/${id}/publish`,
    {
      ...authOptions(token),
      method: 'POST',
      body: JSON.stringify(note?.trim() ? { note: note.trim() } : {}),
    }
  )
  return res.data
}

export async function listAiWorkflowVersions(token: string | null, id: number) {
  const res = await apiRequest<{ data: { items: AiWorkflowVersionItem[] } }>(
    `/api/v1/system/ai-workflows/${id}/versions`,
    authOptions(token)
  )
  return res.data.items
}

export async function rollbackAiWorkflow(
  token: string | null,
  id: number,
  version: number,
  publish = false
) {
  const res = await apiRequest<{ data: AiWorkflowItem }>(
    `/api/v1/system/ai-workflows/${id}/rollback`,
    {
      ...authOptions(token),
      method: 'POST',
      body: JSON.stringify({ version, publish }),
    }
  )
  return res.data
}

export async function deleteAiWorkflow(token: string | null, id: number) {
  await apiRequest(`/api/v1/system/ai-workflows/${id}`, {
    ...authOptions(token),
    method: 'DELETE',
  })
}

export async function runAiWorkflow(
  token: string | null,
  id: number,
  input: Record<string, unknown> = {}
) {
  const res = await apiRequest<{ data: AiWorkflowRunItem }>(
    `/api/v1/system/ai-workflows/${id}/run`,
    {
      ...authOptions(token),
      method: 'POST',
      body: JSON.stringify({ input }),
    }
  )
  return res.data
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
  await apiRequest(`/api/v1/system/ai-workflows/runs/${runId}/cancel`, {
    ...authOptions(token),
    method: 'POST',
  })
}

export async function listAiWorkflowRuns(token: string | null, id: number) {
  const res = await apiRequest<{ data: { items: AiWorkflowRunItem[] } }>(
    `/api/v1/system/ai-workflows/${id}/runs`,
    authOptions(token)
  )
  return res.data.items
}

export interface WorkflowToolOption {
  name: string
  label: string
  description: string
  parameters?: Record<string, unknown>
}

export async function listWorkflowTools(token: string | null) {
  const res = await apiRequest<{ data: { items: WorkflowToolOption[] } }>(
    '/api/v1/system/ai-workflows/tools',
    authOptions(token)
  )
  return res.data.items
}

export async function resumeAiWorkflowRun(
  token: string | null,
  runId: number,
  approved: boolean,
  comment?: string,
  overrideVariables?: Record<string, unknown>
) {
  const res = await apiRequest<{ data: AiWorkflowRunItem }>(
    `/api/v1/system/ai-workflows/runs/${runId}/resume`,
    {
      ...authOptions(token),
      method: 'POST',
      body: JSON.stringify({
        approved,
        ...(comment?.trim() ? { comment: comment.trim() } : {}),
        ...(overrideVariables && Object.keys(overrideVariables).length > 0
          ? { overrideVariables }
          : {}),
      }),
    }
  )
  return res.data
}
