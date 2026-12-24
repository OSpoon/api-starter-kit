import { randomUUID } from 'node:crypto'

import type { AiChatExtensionUiRequest } from '@api-starter-kit/ai-chat-contract'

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

type PendingExtensionUiEntry = {
  runKey: string
  method: AiChatExtensionUiRequest['method']
  resolve: (value: string | boolean | undefined) => void
  cleanup: () => void
}

const activeRuns = new Map<string, RegisteredRun>()
const claimedConversations = new Map<string, ClaimedConversation>()
const pendingExtensionUiRequests = new Map<string, PendingExtensionUiEntry>()
const DEFAULT_EXTENSION_UI_TIMEOUT_MS = 120_000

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

function cancelPendingExtensionUiForRun(runKey: string) {
  for (const [requestId, entry] of pendingExtensionUiRequests) {
    if (entry.runKey !== runKey) continue
    pendingExtensionUiRequests.delete(requestId)
    entry.cleanup()
    entry.resolve(entry.method === 'confirm' ? false : undefined)
  }
}

export function createAiAgentExtensionUiRequest(input: {
  conversationId: number
  userId: number
  request: Omit<AiChatExtensionUiRequest, 'requestId'>
  onRequest: (request: AiChatExtensionUiRequest) => void
  signal?: AbortSignal
}): Promise<string | boolean | undefined> {
  const runKey = key(input.conversationId, input.userId)
  const requestId = randomUUID()
  const fallback = input.request.method === 'confirm' ? false : undefined
  if (input.signal?.aborted) return Promise.resolve(fallback)

  return new Promise<string | boolean | undefined>((resolve) => {
    const timeoutMs = input.request.timeoutMs ?? DEFAULT_EXTENSION_UI_TIMEOUT_MS
    let timer: NodeJS.Timeout | undefined
    const onAbort = () => {
      pendingExtensionUiRequests.delete(requestId)
      cleanup()
      resolve(fallback)
    }
    const cleanup = () => {
      if (timer) clearTimeout(timer)
      input.signal?.removeEventListener('abort', onAbort)
    }
    timer = timeoutMs > 0 ? setTimeout(onAbort, timeoutMs) : undefined
    input.signal?.addEventListener('abort', onAbort, { once: true })

    pendingExtensionUiRequests.set(requestId, {
      runKey,
      method: input.request.method,
      resolve,
      cleanup,
    })
    input.onRequest({ ...input.request, requestId })
  })
}

export function resolveAiAgentExtensionUiRequest(
  conversationId: number,
  userId: number,
  requestId: string,
  value: string | boolean | undefined
) {
  const entry = pendingExtensionUiRequests.get(requestId)
  if (!entry || entry.runKey !== key(conversationId, userId)) return false
  pendingExtensionUiRequests.delete(requestId)
  entry.cleanup()
  entry.resolve(value)
  return true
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
  const runKey = key(conversationId, userId)
  const claim = claimedConversations.get(runKey)
  if (!claim) return false
  cancelPendingExtensionUiForRun(runKey)
  claim.abortController?.abort()
  activeRuns.get(runKey)?.control.abort()
  await claim.finished
  return true
}

export function getAiAgentRun(conversationId: number, userId: number) {
  return activeRuns.get(key(conversationId, userId))
}

export function releaseAiAgentRun(conversationId: number, userId: number, agentRunId: string) {
  const runKey = key(conversationId, userId)
  cancelPendingExtensionUiForRun(runKey)
  if (activeRuns.get(runKey)?.agentRunId === agentRunId) {
    activeRuns.delete(runKey)
  }
  releaseAiAgentConversation(conversationId, userId)
}

export function releaseAiAgentConversation(conversationId: number, userId: number) {
  const runKey = key(conversationId, userId)
  cancelPendingExtensionUiForRun(runKey)
  const claim = claimedConversations.get(runKey)
  if (!claim) return
  claimedConversations.delete(runKey)
  claim.finish()
}
