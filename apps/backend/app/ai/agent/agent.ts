import type { AgentToolResult as PiToolResult, ThinkingLevel } from '@earendil-works/pi-agent-core'
import type { Model, Usage } from '@earendil-works/pi-ai'
import type { AgentSessionEvent } from '@earendil-works/pi-coding-agent'
import type { StoredTrace } from '@earendil-works/pi-telemetry'

export type AgentTextPart = { type: 'text'; text: string }
export type AgentToolCallPart = { type: 'toolCall'; id?: string; name: string; arguments?: unknown }
export type AgentContentPart = AgentTextPart | AgentToolCallPart | Record<string, unknown>

export type AgentSessionMessage = {
  role: 'system' | 'user' | 'assistant' | 'toolResult'
  content: string | AgentContentPart[]
  timestamp: number
  sourceMessageId?: number
  [key: string]: unknown
}

export type AgentChatMessage = {
  role: 'user' | 'assistant' | 'system'
  content: string
  id?: number
  image?: { data: string; mimeType: string }
}

export type AgentToolResult = PiToolResult<unknown>

export type AgentToolParameters = {
  type: 'object'
  properties?: Record<string, unknown>
  required?: readonly string[]
  additionalProperties?: boolean | Record<string, unknown>
  [key: string]: unknown
}

export type AgentModelCost = Model<'openai-completions'>['cost']
export type AgentTool = {
  exposure?: 'deferred'
  name: string
  label?: string
  description: string
  parameters: AgentToolParameters
  executionMode?: 'parallel' | 'sequential'
  prepareConfirmation?: (args: unknown) => Promise<unknown>
  execute: (
    toolCallId: string,
    args: unknown,
    signal?: AbortSignal,
    onUpdate?: (partialResult: AgentToolResult) => void
  ) => Promise<AgentToolResult>
}

export type AgentModelConfig = {
  providerId: string
  api: 'openai-completions'
  modelId: string
  baseUrl: string
  apiKey?: string
  contextWindow: number
  maxTokens: number
  reasoning: boolean
  reasoningLevel: ThinkingLevel
  cost: AgentModelCost
}

export type AgentModelInfo = {
  providerId: string
  modelId: string
  baseUrl: string
  contextWindow: number
  maxTokens: number
}

export type AgentModelUsage = {
  providerId: string
  modelId: string
  baseUrl: string
  usage: Usage
  status: 'completed' | 'failed'
}

export type AgentAssistantMessage = {
  providerId: string
  modelId: string
  text: string
  hasToolCall: boolean
  usage: Usage
  stopReason: string
  errorMessage?: string
}

export type AgentEvent =
  | Extract<
      AgentSessionEvent,
      { type: 'agent_settled' | 'tool_execution_start' | 'tool_execution_update' }
    >
  | { type: 'retry'; attempt: number; maxAttempts: number; delayMs: number }
  | { type: 'message_start'; role: 'user' | 'assistant' }
  | { type: 'text_delta'; delta: string }
  | { type: 'thinking_delta'; delta: string }
  | { type: 'toolcall_start' }
  | {
      type: 'message_end'
      message: AgentAssistantMessage
      retrying?: boolean
    }
  | (Omit<Extract<AgentSessionEvent, { type: 'tool_execution_end' }>, 'result'> & {
      result: AgentToolResult
    })
  | { type: 'confirmation_requested'; toolCallId: string; confirmation: unknown }
  | { type: 'task_plan_updated'; steps: Array<Record<string, unknown>> }

export type AgentSessionState = {
  version: 1
  summary?: string
  messages: AgentSessionMessage[]
}

export type AgentControl = {
  steer(content: string, sourceMessageId: number): Promise<void>
  followUp(content: string, sourceMessageId: number): Promise<void>
  abort(): void
}

export type AgentSession = {
  events: AsyncIterable<AgentEvent>
  control: AgentControl
  completion: Promise<void>
  model: AgentModelInfo
  traceStore?: {
    findTraces(input: { limit: number }): Promise<{ traces: readonly StoredTrace[] }>
  }
  prompt(
    content: string,
    sourceMessageId?: number,
    image?: { data: string; mimeType: string }
  ): Promise<void>
  getSessionState(): AgentSessionState
  dispose(): void
}

export type AgentRunOptions = {
  model: AgentModelConfig
  systemPrompt: string
  tools: AgentTool[] | ((emit: (event: AgentEvent) => void) => Promise<AgentTool[]>)
  messages: AgentChatMessage[]
  sessionState?: unknown
  enableNativeSkills?: boolean
  enabledSkillNames?: string[]
  expandPromptTemplates?: boolean
  sandboxWorkspace?: {
    cwd: string
    allowedToolNames?: string[]
  }
  initialPrompt?: string
  initialPromptMessageId?: number
  initialImage?: { data: string; mimeType: string }
  sessionId: string
  signal?: AbortSignal
  runtimeContext?: {
    initialValue?: string
    refresh?: () => Promise<string | undefined>
  }
  summary?: {
    text?: string | null
    enabled: boolean
    keepRecentTokens: number
    onUsage?: (usage: AgentModelUsage) => void | Promise<void>
  }
  telemetry?: {
    enabled: boolean
    agentRunId?: string
  }
}
