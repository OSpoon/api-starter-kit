import type { HttpContext } from '@adonisjs/core/http'
import type {
  AiChatCitation,
  AiChatCredentialDisclosure,
  AiChatPlanStep,
} from '@api-starter-kit/ai-chat-contract'

export type AiAgentKnowledgeSource = AiChatCitation

export type AiAgentCredentialDisclosure = AiChatCredentialDisclosure

export type AiAgentCapabilityMode = 'full' | 'channel' | 'knowledge-only' | 'automation-readonly'

export type AiAgentTaskPlanStep = Required<Pick<AiChatPlanStep, 'key' | 'label' | 'state'>>

export interface AiAgentToolRequestContext {
  userId: number
  conversationId: number
  auditContext?: HttpContext
  capabilityMode?: AiAgentCapabilityMode
  signal?: AbortSignal
  onKnowledgeSources?: (sources: AiAgentKnowledgeSource[]) => void
  onCredentialDisclosure?: (credential: AiAgentCredentialDisclosure) => void | Promise<void>
  onTaskPlanUpdate?: (steps: AiAgentTaskPlanStep[]) => void | Promise<void>
  onMcpImage?: (image: { data: Buffer; mimeType: string }) => Promise<boolean>
  knowledgeCatalogDocumentIds?: Set<number>
  enabledToolNames?: string[]
  hasPdfAttachments?: boolean
  workflowRun?: boolean
}

export interface AiAgentToolContext extends AiAgentToolRequestContext {
  agentRunId: string
}
