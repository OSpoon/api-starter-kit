import { randomUUID } from 'node:crypto'

import db from '@adonisjs/lucid/services/db'
import {
  Annotation,
  Command,
  END,
  interrupt,
  MemorySaver,
  START,
  StateGraph,
} from '@langchain/langgraph'
import { DateTime } from 'luxon'

import { getAiRequestTimeout } from '#ai/core/ai_agent_config'
import {
  redactAiAgentSensitiveText,
  redactAiAgentSensitiveValue,
} from '#ai/core/ai_agent_sensitive_data'
import { createConfiguredAiAgentTools } from '#ai/registry/ai_agent_tool_registry'
import type AiWorkflow from '#models/ai_workflow'
import type { WorkflowGraph, WorkflowInputField, WorkflowNode } from '#models/ai_workflow'
import AiWorkflowRun, { type WorkflowTraceEntry } from '#models/ai_workflow_run'
import AiWorkflowVersion from '#models/ai_workflow_version'
import {
  applyStartInputSchema,
  evaluateCondition,
  interpolateTemplate,
  renderJsonTemplate,
} from '#services/ai_workflow_expressions'
import { readRuntimeLlmConfiguration } from '#services/llm_configuration_service'

const DEFAULT_CONFIRM_EXPIRY_HOURS = 24
const DEFAULT_TOOL_TIMEOUT_MS = 60_000
const activeRunControllers = new Map<number, AbortController>()

interface ConfirmResumePayload {
  approved: boolean
  comment?: string
  overrideVariables?: Record<string, unknown>
}

interface ConfirmInterruptPayload {
  nodeId: string
  label: string
  prompt: string
}

function serializeCheckpointMemory(checkpointer: MemorySaver): string {
  return JSON.stringify(
    { storage: checkpointer.storage, writes: checkpointer.writes },
    (_key, value: unknown) =>
      value instanceof Uint8Array ? { __wfU8: Buffer.from(value).toString('base64') } : value
  )
}

function restoreCheckpointMemory(raw: unknown): MemorySaver {
  const saver = new MemorySaver()
  if (typeof raw !== 'string' || !raw.trim()) return saver
  try {
    const parsed = JSON.parse(raw, (_key, value: unknown) => {
      if (
        value &&
        typeof value === 'object' &&
        !Array.isArray(value) &&
        '__wfU8' in value &&
        typeof (value as { __wfU8?: unknown }).__wfU8 === 'string' &&
        Object.keys(value).length === 1
      ) {
        return new Uint8Array(Buffer.from((value as { __wfU8: string }).__wfU8, 'base64'))
      }
      return value
    }) as { storage?: MemorySaver['storage']; writes?: MemorySaver['writes'] }
    if (parsed?.storage && typeof parsed.storage === 'object') {
      saver.storage = parsed.storage
    }
    if (parsed?.writes && typeof parsed.writes === 'object') {
      saver.writes = parsed.writes
    }
  } catch {
    // Ignore corrupted checkpoint and start fresh
  }
  return saver
}

export async function resolveWorkflowRunGraph(
  workflow: AiWorkflow,
  run: AiWorkflowRun
): Promise<WorkflowGraph> {
  if (run.state?.usePublished) {
    if (run.workflowVersion) {
      const snapshot = await AiWorkflowVersion.query()
        .where('workflow_id', workflow.id)
        .where('version', run.workflowVersion)
        .first()
      if (snapshot?.graph) return snapshot.graph
    }
    return workflow.publishedGraph ?? workflow.graph
  }
  return workflow.graph
}

export function cancelActiveWorkflowRun(runId: number): boolean {
  const controller = activeRunControllers.get(runId)
  if (!controller) return false
  controller.abort(new Error('工作流已被用户手动中止'))
  return true
}

export async function expireStaleWorkflowRuns(workflowId?: number) {
  const cutoff = DateTime.now().minus({ hours: DEFAULT_CONFIRM_EXPIRY_HOURS }).toSQL()
  if (!cutoff) return
  const query = AiWorkflowRun.query()
    .where('status', 'waiting_confirmation')
    .where('updated_at', '<', cutoff)
  if (workflowId) {
    query.where('workflow_id', workflowId)
  }
  await query.update({
    status: 'expired',
    error: `人工确认已超过 ${DEFAULT_CONFIRM_EXPIRY_HOURS} 小时未处理，自动过期`,
    completed_at: DateTime.now().toSQL(),
  })
}

const WorkflowStateAnnotation = Annotation.Root({
  input: Annotation<Record<string, unknown>>({
    reducer: (_prev, next) => next,
    default: () => ({}),
  }),
  variables: Annotation<Record<string, unknown>>({
    reducer: (prev, next) => ({ ...prev, ...next }),
    default: () => ({}),
  }),
  confirmations: Annotation<Record<string, { approved: boolean; comment?: string }>>({
    reducer: (prev, next) => ({ ...prev, ...next }),
    default: () => ({}),
  }),
  trace: Annotation<WorkflowTraceEntry[]>({
    reducer: (prev, next) => [...prev, ...next],
    default: () => [],
  }),
  suspendedNodeId: Annotation<string | null>({
    reducer: (_prev, next) => next,
    default: () => null,
  }),
  completedNodeIds: Annotation<string[]>({
    reducer: (prev, next) => [...new Set([...prev, ...next])],
    default: () => [],
  }),
  output: Annotation<string | null>({
    reducer: (_prev, next) => next,
    default: () => null,
  }),
  promptTokens: Annotation<number>({
    reducer: (prev, next) => prev + next,
    default: () => 0,
  }),
  completionTokens: Annotation<number>({
    reducer: (prev, next) => prev + next,
    default: () => 0,
  }),
  totalTokens: Annotation<number>({
    reducer: (prev, next) => prev + next,
    default: () => 0,
  }),
})

type WorkflowState = typeof WorkflowStateAnnotation.State

class WorkflowCancelledError extends Error {
  constructor(message = '工作流已被手动中止') {
    super(message)
    this.name = 'WorkflowCancelledError'
  }
}

function throwIfAborted(signal?: AbortSignal) {
  if (signal?.aborted) {
    throw new WorkflowCancelledError()
  }
}

function combineSignals(parent: AbortSignal | undefined, timeoutMs: number): AbortSignal {
  const timeoutSignal = AbortSignal.timeout(timeoutMs)
  if (!parent) return timeoutSignal
  return AbortSignal.any([parent, timeoutSignal])
}

async function runWithTimeoutAndSignal<T>(
  fn: (signal: AbortSignal) => Promise<T>,
  options: { timeoutMs: number; parentSignal?: AbortSignal; timeoutMessage: string }
): Promise<T> {
  const { timeoutMs, parentSignal, timeoutMessage } = options
  throwIfAborted(parentSignal)
  const effectiveTimeout = Math.min(Math.max(timeoutMs, 1_000), 300_000)
  const combinedSignal = combineSignals(parentSignal, effectiveTimeout)

  return new Promise<T>((resolve, reject) => {
    let settled = false
    const onAbort = () => {
      if (settled) return
      settled = true
      if (parentSignal?.aborted) {
        reject(new WorkflowCancelledError())
      } else {
        reject(new Error(timeoutMessage))
      }
    }

    if (combinedSignal.aborted) {
      onAbort()
      return
    }
    combinedSignal.addEventListener('abort', onAbort, { once: true })

    fn(combinedSignal).then(
      (value) => {
        if (settled) return
        settled = true
        combinedSignal.removeEventListener('abort', onAbort)
        resolve(value)
      },
      (error) => {
        if (settled) return
        settled = true
        combinedSignal.removeEventListener('abort', onAbort)
        if (parentSignal?.aborted) {
          reject(new WorkflowCancelledError())
        } else if (
          error instanceof Error &&
          (error.name === 'TimeoutError' || error.name === 'AbortError')
        ) {
          reject(new Error(timeoutMessage))
        } else {
          reject(error)
        }
      }
    )
  })
}

async function runWithRetry<T>(
  fn: (attempt: number) => Promise<T>,
  options: { retryCount: number; signal?: AbortSignal }
): Promise<{ value: T; retries: number }> {
  const maxRetries = Math.min(Math.max(0, Math.floor(options.retryCount)), 3)
  let attempt = 0
  while (true) {
    throwIfAborted(options.signal)
    try {
      const value = await fn(attempt)
      return { value, retries: attempt }
    } catch (error) {
      if (error instanceof WorkflowCancelledError || options.signal?.aborted) {
        throw new WorkflowCancelledError()
      }
      if (attempt >= maxRetries) {
        throw error
      }
      attempt += 1
      await new Promise((resolve) => setTimeout(resolve, 400 * attempt))
    }
  }
}

interface LlmInvokeOptions {
  prompt: string
  systemPrompt?: string
  model?: string
  temperature?: number
  responseFormat?: 'text' | 'json'
  timeoutMs?: number
  signal?: AbortSignal
}

interface LlmInvokeResult {
  content: string
  usage: {
    promptTokens: number
    completionTokens: number
    totalTokens: number
  }
}

async function invokeConfiguredLlm(options: LlmInvokeOptions): Promise<LlmInvokeResult> {
  const config = await readRuntimeLlmConfiguration()
  const apiKey = config.chat.apiKey?.trim()
  const model = options.model?.trim() || config.chat.model?.trim()
  if (!apiKey || !model) {
    throw new Error('未配置聊天模型或 API Key，请在系统设置中完成模型配置后再运行 LLM 节点')
  }

  const baseUrl = (config.chat.baseURL ?? 'https://api.openai.com/v1').replace(/\/+$/, '')
  const defaultTimeout = Math.max(await getAiRequestTimeout(), 120_000)
  const timeoutMs =
    options.timeoutMs && options.timeoutMs > 0
      ? Math.min(Math.max(options.timeoutMs, 3_000), 300_000)
      : defaultTimeout

  const messages: Array<{ role: 'system' | 'user'; content: string }> = []
  if (options.systemPrompt?.trim()) {
    messages.push({ role: 'system', content: options.systemPrompt.trim() })
  }
  messages.push({ role: 'user', content: options.prompt })

  const body: Record<string, unknown> = {
    model,
    messages,
    max_tokens: config.chat.maxTokens || 2048,
  }
  if (
    typeof options.temperature === 'number' &&
    !Number.isNaN(options.temperature) &&
    options.temperature >= 0 &&
    options.temperature <= 2
  ) {
    body.temperature = options.temperature
  }
  if (options.responseFormat === 'json') {
    body.response_format = { type: 'json_object' }
  }

  let response: Response
  try {
    response = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      signal: combineSignals(options.signal, timeoutMs),
      body: JSON.stringify(body),
    })
  } catch (error) {
    if (options.signal?.aborted) {
      throw new WorkflowCancelledError()
    }
    if (error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError')) {
      throw new Error(`LLM 调用超时（超过 ${Math.round(timeoutMs / 1000)} 秒）`)
    }
    throw error
  }

  if (!response.ok) {
    const errText = await response.text().catch(() => '')
    throw new Error(`LLM 调用失败 (${response.status}): ${errText.slice(0, 200)}`)
  }

  const json = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>
    usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number }
  }
  const promptTokens = Number(json.usage?.prompt_tokens ?? 0) || 0
  const completionTokens = Number(json.usage?.completion_tokens ?? 0) || 0
  const totalTokens = Number(json.usage?.total_tokens ?? promptTokens + completionTokens) || 0
  return {
    content: json.choices?.[0]?.message?.content?.trim() ?? '',
    usage: { promptTokens, completionTokens, totalTokens },
  }
}

const INTERNAL_AGENT_ONLY_TOOLS = new Set([
  'update_task_plan',
  'list_agent_skills',
  'load_agent_skill',
  'bash',
  'run_ai_workflow',
])

const BUILTIN_TOOL_META: Record<string, { label: string; description: string }> = {
  search_knowledge_catalog: {
    label: '查找知识文档',
    description: '根据问题查找当前会话可访问的候选知识文档，供后续选择并检索正文。',
  },
  search_knowledge: {
    label: '检索文档内容',
    description: '在已选知识文档中检索与问题相关的正文片段，作为回答依据。',
  },
  read_pdf_attachment: {
    label: '读取 PDF 附件',
    description: '读取当前会话中用户已授权的 PDF，需要配置 MinerU。',
  },
}

export async function listAvailableWorkflowTools(userId: number) {
  const [tools, docs] = await Promise.all([
    createConfiguredAiAgentTools({
      userId,
      conversationId: 0,
      agentRunId: `wf-catalog-${randomUUID()}`,
      capabilityMode: 'full',
    }),
    db
      .from('knowledge_documents')
      .select('id', 'title')
      .orderBy('updated_at', 'desc')
      .limit(50)
      .catch(() => [] as Array<{ id: number; title: string }>),
  ])

  const docOptions = docs.map((doc) => ({ value: doc.id, label: doc.title }))

  return tools
    .filter((tool) => !INTERNAL_AGENT_ONLY_TOOLS.has(tool.name))
    .map((tool) => {
      const builtin = BUILTIN_TOOL_META[tool.name]
      let parameters = tool.parameters as Record<string, unknown>

      if (tool.name === 'search_knowledge_catalog') {
        parameters = {
          type: 'object',
          required: ['query'],
          properties: {
            query: {
              type: 'string',
              title: '检索关键词',
              description: '输入要查找的问题或关键词，可点击下方变量引用上游内容',
              default: '{{prompt}}',
            },
            limit: {
              type: 'integer',
              title: '返回条数',
              description: '最多返回几篇候选文档，例如 5',
              default: 5,
            },
          },
        }
      } else if (tool.name === 'search_knowledge') {
        parameters = {
          type: 'object',
          required: ['query'],
          properties: {
            query: {
              type: 'string',
              title: '检索关键词',
              description: '输入要检索正文的问题或关键词',
              default: '{{prompt}}',
            },
            documentIds: {
              type: 'array',
              title: '选择知识文档（可选）',
              description: '点选要检索的知识文档；不选时自动按关键词查找匹配文档',
              options: docOptions,
            },
            limit: {
              type: 'integer',
              title: '返回片段数',
              description: '最多返回几段正文摘录，例如 5',
              default: 5,
            },
          },
        }
      }

      return {
        name: tool.name,
        label: builtin?.label ?? tool.label ?? tool.name,
        description: builtin?.description ?? tool.description,
        parameters,
      }
    })
}

export type WorkflowNodeEvent =
  | { type: 'run_started'; runId: number }
  | { type: 'node_start'; nodeId: string; label: string }
  | {
      type: 'node_done'
      nodeId: string
      label: string
      status: 'completed' | 'suspended' | 'failed'
      durationMs?: number
    }

function buildCompiledGraph(
  graph: WorkflowGraph,
  userId: number,
  options: {
    checkpointer: MemorySaver
    allowConfirm?: boolean
    onEvent?: (event: WorkflowNodeEvent) => void
    signal?: AbortSignal
  }
) {
  const { checkpointer, allowConfirm = true, onEvent, signal } = options
  const builder = new StateGraph(WorkflowStateAnnotation)
  const nodeMap = new Map<string, WorkflowNode>(graph.nodes.map((node) => [node.id, node]))

  const outgoingBySource = new Map<string, typeof graph.edges>()
  for (const edge of graph.edges) {
    if (!nodeMap.has(edge.source) || !nodeMap.has(edge.target)) continue
    const list = outgoingBySource.get(edge.source) ?? []
    list.push(edge)
    outgoingBySource.set(edge.source, list)
  }

  for (const node of graph.nodes) {
    const outgoing = outgoingBySource.get(node.id) ?? []
    const hasErrorBranch = outgoing.some((e) => e.sourceHandle === 'error')

    builder.addNode(node.id, async (state: WorkflowState): Promise<Partial<WorkflowState>> => {
      throwIfAborted(signal)

      const startMs = Date.now()
      const startedAt = DateTime.now().toISO() ?? new Date().toISOString()
      const label = node.label || node.type
      const mergedVars = { ...state.input, ...state.variables }
      const retryCount = Number(node.data?.retryCount ?? 0) || 0
      const timeoutMs = Number(node.data?.timeoutMs ?? 0) || 0
      onEvent?.({ type: 'node_start', nodeId: node.id, label })

      if (node.type === 'confirm') {
        const rawConfirmPrompt =
          typeof node.data?.prompt === 'string' && node.data.prompt.trim()
            ? node.data.prompt.trim()
            : '等待人工确认'
        const confirmPrompt = interpolateTemplate(rawConfirmPrompt, mergedVars) || '等待人工确认'

        if (!allowConfirm) {
          const durationMs = Date.now() - startMs
          onEvent?.({ type: 'node_done', nodeId: node.id, label, status: 'failed', durationMs })
          throw new Error(`定时任务或无头模式下不支持人工确认节点「${label}」`)
        }

        const decision = interrupt({
          nodeId: node.id,
          label,
          prompt: confirmPrompt,
        } satisfies ConfirmInterruptPayload) as ConfirmResumePayload

        if (!decision?.approved) {
          onEvent?.({
            type: 'node_done',
            nodeId: node.id,
            label,
            status: 'failed',
            durationMs: Date.now() - startMs,
          })
          throw new Error(
            `节点「${label}」被人工拒绝${decision?.comment ? `：${decision.comment}` : ''}`
          )
        }

        const durationMs = Date.now() - startMs
        onEvent?.({ type: 'node_done', nodeId: node.id, label, status: 'completed', durationMs })
        const resumedVars: Record<string, unknown> = {
          ...(decision.overrideVariables ?? {}),
          ...(decision.comment ? { confirmComment: decision.comment } : {}),
        }
        return {
          completedNodeIds: [node.id],
          suspendedNodeId: null,
          confirmations: {
            [node.id]: { approved: true, comment: decision.comment },
          },
          variables: resumedVars,
          trace: [
            {
              nodeId: node.id,
              nodeType: node.type,
              label,
              status: 'completed',
              startedAt,
              completedAt: DateTime.now().toISO() ?? new Date().toISOString(),
              durationMs,
              input: { prompt: confirmPrompt },
              output: { approved: true, comment: decision.comment ?? null },
            },
          ],
        }
      }

      let nodeInput: unknown = mergedVars
      let nodeOutput: unknown = null
      const nextVars: Record<string, unknown> = {}
      let tokenUsage: { promptTokens: number; completionTokens: number; totalTokens: number } = {
        promptTokens: 0,
        completionTokens: 0,
        totalTokens: 0,
      }
      let retriesUsed = 0

      try {
        if (node.type === 'start') {
          const schema = node.data?.inputSchema as WorkflowInputField[] | undefined
          const validatedInput = applyStartInputSchema(state.input, schema)
          nodeInput = validatedInput
          nodeOutput = validatedInput
          Object.assign(nextVars, validatedInput)
        } else if (node.type === 'llm') {
          const promptTemplate = typeof node.data?.prompt === 'string' ? node.data.prompt : ''
          const renderedPrompt = interpolateTemplate(promptTemplate, mergedVars)
          const systemTemplate =
            typeof node.data?.systemPrompt === 'string' ? node.data.systemPrompt : ''
          const renderedSystem = systemTemplate
            ? interpolateTemplate(systemTemplate, mergedVars)
            : undefined
          const modelOverride =
            typeof node.data?.model === 'string' && node.data.model.trim()
              ? node.data.model.trim()
              : undefined
          const temperature =
            node.data?.temperature !== undefined && node.data?.temperature !== ''
              ? Number(node.data.temperature)
              : undefined
          const responseFormat = node.data?.responseFormat === 'json' ? 'json' : 'text'

          nodeInput = {
            prompt: renderedPrompt,
            ...(renderedSystem ? { systemPrompt: renderedSystem } : {}),
            ...(modelOverride ? { model: modelOverride } : {}),
          }
          const { value: llmResult, retries } = await runWithRetry(
            () =>
              invokeConfiguredLlm({
                prompt: renderedPrompt,
                systemPrompt: renderedSystem,
                model: modelOverride,
                temperature,
                responseFormat,
                timeoutMs: timeoutMs || undefined,
                signal,
              }),
            { retryCount, signal }
          )
          retriesUsed = retries
          tokenUsage = llmResult.usage
          nodeOutput = llmResult.content
          nextVars[node.id] = llmResult.content
          nextVars.lastOutput = llmResult.content
          const outputKey =
            typeof node.data?.outputKey === 'string' ? node.data.outputKey.trim() : ''
          if (outputKey) {
            nextVars[outputKey] = llmResult.content
          }
        } else if (node.type === 'tool') {
          const toolName = typeof node.data?.toolName === 'string' ? node.data.toolName.trim() : ''
          const argsTemplate =
            typeof node.data?.argsTemplate === 'string' ? node.data.argsTemplate.trim() : ''
          let parsedArgs: Record<string, unknown> = {}
          if (argsTemplate) {
            const parsed = renderJsonTemplate(argsTemplate, mergedVars)
            if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
              parsedArgs = parsed as Record<string, unknown>
            } else {
              throw new Error(`工具「${toolName || label}」的参数模板必须为 JSON 对象`)
            }
          }
          if (
            (toolName === 'search_knowledge_catalog' || toolName === 'search_knowledge') &&
            !parsedArgs.query
          ) {
            const fallbackQuery =
              (typeof mergedVars.prompt === 'string' && mergedVars.prompt.trim()) ||
              (typeof mergedVars.lastOutput === 'string' && mergedVars.lastOutput.trim()) ||
              ''
            if (fallbackQuery) parsedArgs.query = fallbackQuery
          }
          nodeInput = { toolName, args: parsedArgs }
          const toolTimeoutMs = timeoutMs > 0 ? timeoutMs : DEFAULT_TOOL_TIMEOUT_MS

          const { value: textAndDetails, retries } = await runWithRetry(
            async () =>
              runWithTimeoutAndSignal(
                async (toolSignal) => {
                  const tools = await createConfiguredAiAgentTools({
                    userId,
                    conversationId: 0,
                    agentRunId: `wf-run-${randomUUID()}`,
                    capabilityMode: 'full',
                  })
                  const matched = tools.find((item) => item.name === toolName)
                  if (!matched) {
                    throw new Error(`未找到已启用工具「${toolName}」`)
                  }
                  if (toolName === 'search_knowledge') {
                    const catalogTool = tools.find(
                      (item) => item.name === 'search_knowledge_catalog'
                    )
                    if (
                      catalogTool &&
                      typeof parsedArgs.query === 'string' &&
                      parsedArgs.query.trim()
                    ) {
                      const catalogResult = await catalogTool.execute(
                        `wf-call-${randomUUID()}`,
                        {
                          query: parsedArgs.query,
                          limit: typeof parsedArgs.limit === 'number' ? parsedArgs.limit : 5,
                        },
                        toolSignal
                      )
                      const hasDocIds =
                        Array.isArray(parsedArgs.documentIds) && parsedArgs.documentIds.length > 0
                      if (!hasDocIds) {
                        const details = catalogResult.details as
                          | { sources?: Array<{ documentId?: unknown }> }
                          | undefined
                        const ids = (details?.sources ?? [])
                          .map((s) => Number(s.documentId))
                          .filter((id) => Number.isSafeInteger(id) && id > 0)
                        if (ids.length > 0) {
                          parsedArgs.documentIds = ids
                        }
                      }
                    }
                  }
                  const toolResult = await matched.execute(
                    `wf-call-${randomUUID()}`,
                    parsedArgs,
                    toolSignal
                  )
                  const textOutput = toolResult.content
                    .filter((part): part is { type: 'text'; text: string } => part.type === 'text')
                    .map((part) => part.text)
                    .join('\n')
                  return textOutput || toolResult.details
                },
                {
                  timeoutMs: toolTimeoutMs,
                  parentSignal: signal,
                  timeoutMessage: `工具「${toolName || label}」调用超时（超过 ${Math.round(toolTimeoutMs / 1000)} 秒）`,
                }
              ),
            { retryCount, signal }
          )
          retriesUsed = retries
          nodeOutput = textAndDetails
          nextVars[node.id] = nodeOutput
          nextVars.lastOutput = nodeOutput
          const outputKey =
            typeof node.data?.outputKey === 'string' ? node.data.outputKey.trim() : ''
          if (outputKey) {
            nextVars[outputKey] = nodeOutput
          }
        } else if (node.type === 'transform') {
          const template = typeof node.data?.template === 'string' ? node.data.template : ''
          const outputFormat = node.data?.outputFormat === 'json' ? 'json' : 'text'
          nodeInput = { template, outputFormat }
          if (outputFormat === 'json') {
            try {
              nodeOutput = renderJsonTemplate(template, mergedVars)
            } catch {
              throw new Error(`数据转换节点「${label}」的 JSON 模板格式不合法`)
            }
          } else {
            nodeOutput = interpolateTemplate(template, mergedVars)
          }
          nextVars[node.id] = nodeOutput
          nextVars.lastOutput = nodeOutput
          const outputKey =
            typeof node.data?.outputKey === 'string' ? node.data.outputKey.trim() : ''
          if (outputKey) {
            nextVars[outputKey] = nodeOutput
          }
        } else if (node.type === 'condition') {
          const expression = typeof node.data?.expression === 'string' ? node.data.expression : ''
          const passed = evaluateCondition(expression, mergedVars)
          nodeInput = { expression }
          nodeOutput = { expression, passed }
          nextVars[node.id] = passed
          nextVars[`${node.id}_passed`] = passed
        } else if (node.type === 'end') {
          const outputTemplate =
            typeof node.data?.output === 'string' ? node.data.output : '{{lastOutput}}'
          const finalOutput = interpolateTemplate(outputTemplate, mergedVars)
          const durationMs = Date.now() - startMs
          onEvent?.({ type: 'node_done', nodeId: node.id, label, status: 'completed', durationMs })
          return {
            completedNodeIds: [node.id],
            output: finalOutput,
            trace: [
              {
                nodeId: node.id,
                nodeType: node.type,
                label,
                status: 'completed',
                startedAt,
                completedAt: DateTime.now().toISO() ?? new Date().toISOString(),
                durationMs,
                input: { outputTemplate },
                output: finalOutput,
              },
            ],
          }
        }
      } catch (error) {
        if (error instanceof WorkflowCancelledError || signal?.aborted) {
          throw new WorkflowCancelledError()
        }
        if (hasErrorBranch) {
          const errorMessage = error instanceof Error ? error.message : String(error)
          const durationMs = Date.now() - startMs
          onEvent?.({ type: 'node_done', nodeId: node.id, label, status: 'failed', durationMs })
          return {
            completedNodeIds: [node.id],
            variables: {
              lastError: errorMessage,
              [`${node.id}_failed`]: true,
            },
            trace: [
              {
                nodeId: node.id,
                nodeType: node.type,
                label,
                status: 'failed',
                startedAt,
                completedAt: DateTime.now().toISO() ?? new Date().toISOString(),
                durationMs,
                input: nodeInput,
                error: errorMessage,
                retries: retriesUsed,
              },
            ],
          }
        }
        throw error
      }

      const durationMs = Date.now() - startMs
      onEvent?.({ type: 'node_done', nodeId: node.id, label, status: 'completed', durationMs })
      return {
        completedNodeIds: [node.id],
        variables: nextVars,
        promptTokens: tokenUsage.promptTokens,
        completionTokens: tokenUsage.completionTokens,
        totalTokens: tokenUsage.totalTokens,
        trace: [
          {
            nodeId: node.id,
            nodeType: node.type,
            label,
            status: 'completed',
            startedAt,
            completedAt: DateTime.now().toISO() ?? new Date().toISOString(),
            durationMs,
            input: nodeInput,
            output: nodeOutput,
            ...(retriesUsed > 0 ? { retries: retriesUsed } : {}),
            ...(tokenUsage.totalTokens > 0 ? { usage: tokenUsage } : {}),
          },
        ],
      }
    })
  }

  const startNodes = graph.nodes.filter((n) => n.type === 'start')
  const entryNode = startNodes[0] ?? graph.nodes[0]
  if (entryNode) {
    builder.addEdge(START, entryNode.id as '__start__')
  } else {
    builder.addEdge(START, END)
  }

  for (const node of graph.nodes) {
    const outgoing = outgoingBySource.get(node.id) ?? []
    if (node.type === 'end' || outgoing.length === 0) {
      builder.addEdge(node.id as '__start__', END)
      continue
    }

    if (node.type === 'condition') {
      builder.addConditionalEdges(node.id as '__start__', (state: WorkflowState) => {
        if (state.suspendedNodeId) return END
        const passed = Boolean(state.variables[`${node.id}_passed`])
        const handleKey = passed ? 'true' : 'false'
        const handleEdge = outgoing.find((e) => e.sourceHandle === handleKey)
        if (handleEdge) return handleEdge.target
        for (const edge of outgoing) {
          if (evaluateCondition(edge.condition, { ...state.input, ...state.variables })) {
            return edge.target
          }
        }
        return END
      })
      continue
    }

    const errorEdge = outgoing.find((e) => e.sourceHandle === 'error')
    const normalEdges = outgoing.filter((e) => e.sourceHandle !== 'error')

    if (errorEdge) {
      builder.addConditionalEdges(node.id as '__start__', (state: WorkflowState) => {
        if (state.suspendedNodeId) return END
        if (state.variables[`${node.id}_failed`]) return errorEdge.target
        const singleNormalEdge = normalEdges.length === 1 ? normalEdges[0] : undefined
        if (singleNormalEdge && !singleNormalEdge.condition) return singleNormalEdge.target
        for (const edge of normalEdges) {
          if (evaluateCondition(edge.condition, { ...state.input, ...state.variables })) {
            return edge.target
          }
        }
        return END
      })
      continue
    }

    const singleNormalEdge = normalEdges.length === 1 ? normalEdges[0] : undefined
    if (singleNormalEdge && !singleNormalEdge.condition) {
      const targetId = singleNormalEdge.target
      builder.addConditionalEdges(node.id as '__start__', (state: WorkflowState) =>
        state.suspendedNodeId ? END : targetId
      )
      continue
    }

    builder.addConditionalEdges(node.id as '__start__', (state: WorkflowState) => {
      if (state.suspendedNodeId) return END
      for (const edge of normalEdges) {
        if (evaluateCondition(edge.condition, { ...state.input, ...state.variables })) {
          return edge.target
        }
      }
      return END
    })
  }

  return builder.compile({ checkpointer })
}

export interface StartWorkflowRunOptions {
  usePublished?: boolean
  allowConfirm?: boolean
  onEvent?: (event: WorkflowNodeEvent) => void
  signal?: AbortSignal
}

export interface ResumeWorkflowRunOptions {
  overrideVariables?: Record<string, unknown>
  onEvent?: (event: WorkflowNodeEvent) => void
  signal?: AbortSignal
}

export async function startWorkflowRun(
  workflow: AiWorkflow,
  userId: number,
  input: Record<string, unknown> = {},
  onEventOrOptions?: ((event: WorkflowNodeEvent) => void) | StartWorkflowRunOptions
) {
  const opts: StartWorkflowRunOptions =
    typeof onEventOrOptions === 'function'
      ? { onEvent: onEventOrOptions }
      : (onEventOrOptions ?? {})

  const targetGraph =
    opts.usePublished && workflow.publishedGraph ? workflow.publishedGraph : workflow.graph
  const targetVersion = opts.usePublished
    ? (workflow.publishedVersion ?? workflow.version)
    : workflow.version

  const run = await AiWorkflowRun.create({
    workflowId: workflow.id,
    userId,
    workflowName: workflow.name,
    workflowVersion: targetVersion,
    status: 'running',
    currentNodeId: null,
    input,
    state: {
      input,
      variables: {},
      confirmations: {},
      usePublished: Boolean(opts.usePublished),
      graphTraceCount: 0,
    },
    trace: [],
    promptTokens: 0,
    completionTokens: 0,
    totalTokens: 0,
    startedAt: DateTime.now(),
  })

  opts.onEvent?.({ type: 'run_started', runId: run.id })
  return executeWorkflowRun(targetGraph, run, userId, {
    allowConfirm: opts.allowConfirm,
    onEvent: opts.onEvent,
    signal: opts.signal,
  })
}

export async function resumeWorkflowRun(
  workflow: AiWorkflow,
  run: AiWorkflowRun,
  approved: boolean,
  comment?: string,
  onEventOrOptions?: ((event: WorkflowNodeEvent) => void) | ResumeWorkflowRunOptions
) {
  await expireStaleWorkflowRuns(workflow.id)
  await run.refresh()

  if (run.status !== 'waiting_confirmation' || !run.currentNodeId) {
    throw new Error('当前运行记录不处于等待确认状态（可能已处理或已过期）')
  }

  const opts: ResumeWorkflowRunOptions =
    typeof onEventOrOptions === 'function'
      ? { onEvent: onEventOrOptions }
      : (onEventOrOptions ?? {})

  run.status = 'running'
  await run.save()

  const targetGraph = await resolveWorkflowRunGraph(workflow, run)

  return executeWorkflowRun(targetGraph, run, run.userId, {
    resumePayload: {
      approved,
      comment,
      overrideVariables: opts.overrideVariables,
    },
    onEvent: opts.onEvent,
    signal: opts.signal,
  })
}

async function executeWorkflowRun(
  graph: WorkflowGraph,
  run: AiWorkflowRun,
  userId: number,
  options: {
    allowConfirm?: boolean
    resumePayload?: ConfirmResumePayload
    onEvent?: (event: WorkflowNodeEvent) => void
    signal?: AbortSignal
  }
) {
  const controller = new AbortController()
  activeRunControllers.set(run.id, controller)
  const onParentAbort = () => controller.abort(options.signal?.reason)
  if (options.signal) {
    if (options.signal.aborted) controller.abort(options.signal.reason)
    else options.signal.addEventListener('abort', onParentAbort, { once: true })
  }

  const threadId = `wf-run-${run.id}`
  const checkpointer = restoreCheckpointMemory(run.state?._checkpoint)
  const priorGraphTraceCount = Number(run.state?.graphTraceCount ?? 0) || 0

  try {
    const compiled = buildCompiledGraph(graph, userId, {
      checkpointer,
      allowConfirm: options.allowConfirm,
      onEvent: options.onEvent,
      signal: controller.signal,
    })

    const invokeInput: Parameters<typeof compiled.invoke>[0] = options.resumePayload
      ? (new Command({ resume: options.resumePayload }) as Parameters<typeof compiled.invoke>[0])
      : {
          input: run.input,
          variables: (run.state.variables as Record<string, unknown>) ?? {},
          confirmations:
            (run.state.confirmations as Record<string, { approved: boolean; comment?: string }>) ??
            {},
          completedNodeIds: (run.state.completedNodeIds as string[]) ?? [],
          trace: [],
          suspendedNodeId: null,
          output: null,
          promptTokens: 0,
          completionTokens: 0,
          totalTokens: 0,
        }

    const result = (await compiled.invoke(invokeInput, {
      configurable: { thread_id: threadId },
      recursionLimit: 25,
    })) as WorkflowState & {
      __interrupt__?: Array<{ value?: ConfirmInterruptPayload }>
    }

    const newGraphTraces = result.trace.slice(priorGraphTraceCount)
    const interrupts = Array.isArray(result.__interrupt__) ? result.__interrupt__ : []
    const activeInterrupt = interrupts[0]?.value

    const nextTraces: WorkflowTraceEntry[] = [...run.trace, ...newGraphTraces]
    if (activeInterrupt) {
      const nowIso = DateTime.now().toISO() ?? new Date().toISOString()
      options.onEvent?.({
        type: 'node_done',
        nodeId: activeInterrupt.nodeId,
        label: activeInterrupt.label,
        status: 'suspended',
        durationMs: 0,
      })
      nextTraces.push({
        nodeId: activeInterrupt.nodeId,
        nodeType: 'confirm',
        label: activeInterrupt.label,
        status: 'suspended',
        startedAt: nowIso,
        completedAt: nowIso,
        durationMs: 0,
        input: { prompt: activeInterrupt.prompt },
        output: { message: activeInterrupt.prompt },
      })
    }

    run.trace = redactAiAgentSensitiveValue(nextTraces) as WorkflowTraceEntry[]
    run.input = redactAiAgentSensitiveValue(run.input) as Record<string, unknown>

    const sanitizedCoreState = redactAiAgentSensitiveValue({
      input: result.input,
      variables: result.variables,
      confirmations: result.confirmations,
      completedNodeIds: result.completedNodeIds,
      usePublished: Boolean(run.state.usePublished),
      graphTraceCount: result.trace.length,
    }) as Record<string, unknown>

    run.promptTokens = result.promptTokens ?? 0
    run.completionTokens = result.completionTokens ?? 0
    run.totalTokens = result.totalTokens ?? 0

    if (activeInterrupt) {
      run.state = {
        ...sanitizedCoreState,
        _checkpoint: serializeCheckpointMemory(checkpointer),
      }
      run.status = 'waiting_confirmation'
      run.currentNodeId = activeInterrupt.nodeId
    } else {
      run.state = sanitizedCoreState
      run.status = 'completed'
      run.currentNodeId = null
      run.output = result.output ? redactAiAgentSensitiveText(result.output) : null
      run.completedAt = DateTime.now()
      run.durationMs = Math.max(
        0,
        Math.round(run.completedAt.diff(run.startedAt).as('milliseconds'))
      )
    }
    await run.save()
    return run
  } catch (error) {
    if (error instanceof WorkflowCancelledError || controller.signal.aborted) {
      run.status = 'cancelled'
      run.error = '工作流已被手动中止'
    } else {
      run.status = 'failed'
      run.error = redactAiAgentSensitiveText(
        error instanceof Error ? error.message : '工作流执行失败'
      )
    }
    if (run.state && '_checkpoint' in run.state) {
      const restState = { ...run.state }
      delete restState._checkpoint
      run.state = restState
    }
    run.completedAt = DateTime.now()
    run.durationMs = Math.max(0, Math.round(run.completedAt.diff(run.startedAt).as('milliseconds')))
    await run.save()
    return run
  } finally {
    activeRunControllers.delete(run.id)
    if (options.signal) {
      options.signal.removeEventListener('abort', onParentAbort)
    }
  }
}
