import type { AgentControl } from '#ai/agent'

type RegisteredRun = {
  conversationId: number
  userId: number
  agentRunId: string
  control: AgentControl
}

type ClaimedConversation = {
  finished: Promise<void>
  finish: () => void
  abortController?: AbortController
}

const activeRuns = new Map<string, RegisteredRun>()
const claimedConversations = new Map<string, ClaimedConversation>()

function key(conversationId: number, userId: number) {
  return `${userId}:${conversationId}`
}

function createClaim(): ClaimedConversation {
  let finish!: () => void
  const finished = new Promise<void>((resolve) => {
    finish = resolve
  })
  return { finished, finish }
}

export function registerAiAgentRun(run: RegisteredRun) {
  const runKey = key(run.conversationId, run.userId)
  if (!claimedConversations.has(runKey)) claimedConversations.set(runKey, createClaim())
  activeRuns.set(runKey, run)
}

export function claimAiAgentConversation(conversationId: number, userId: number) {
  const runKey = key(conversationId, userId)
  if (claimedConversations.has(runKey)) return false
  claimedConversations.set(runKey, createClaim())
  return true
}

export function registerAiAgentConversationAbortController(
  conversationId: number,
  userId: number,
  abortController: AbortController
) {
  const claim = claimedConversations.get(key(conversationId, userId))
  if (claim) claim.abortController = abortController
}

export async function stopAiAgentConversation(conversationId: number, userId: number) {
  const claim = claimedConversations.get(key(conversationId, userId))
  if (!claim) return false
  claim.abortController?.abort()
  activeRuns.get(key(conversationId, userId))?.control.abort()
  await claim.finished
  return true
}

export function getAiAgentRun(conversationId: number, userId: number) {
  return activeRuns.get(key(conversationId, userId))
}

export function releaseAiAgentRun(conversationId: number, userId: number, agentRunId: string) {
  const runKey = key(conversationId, userId)
  if (activeRuns.get(runKey)?.agentRunId === agentRunId) {
    activeRuns.delete(runKey)
  }
  releaseAiAgentConversation(conversationId, userId)
}

export function releaseAiAgentConversation(conversationId: number, userId: number) {
  const runKey = key(conversationId, userId)
  const claim = claimedConversations.get(runKey)
  if (!claim) return
  claimedConversations.delete(runKey)
  claim.finish()
}
