import type { AgentMessage } from '@earendil-works/pi-agent-core'

export type PiAgentMessage = AgentMessage & {
  sourceMessageId?: number
  isContextSummary?: boolean
}
