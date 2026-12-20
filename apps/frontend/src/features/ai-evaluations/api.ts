import { ApiError } from '@api-starter-kit/api-client/api'
import { readItem } from '@api-starter-kit/api-client/api-types'
import { tuyau, tuyauAuthHeaders, unwrapTuyau } from '@api-starter-kit/api-client/tuyau'

export type AiEvaluationCase = {
  id: number
  sourceConversationId: number | null
  name: string
  question: string
  referenceAnswer: string
  expectedTools: string[]
  expectedToolSequence: string[]
  requiredTerms: string[]
  forbiddenTerms: string[]
  mockToolOutputs: Record<string, unknown>
  createdAt: string
  updatedAt: string
}

export type AiEvaluationCaseInput = Omit<AiEvaluationCase, 'id' | 'createdAt' | 'updatedAt'>

export type AiEvaluationCaseResult = {
  caseId: number
  caseName: string
  question: string
  referenceAnswer: string
  actualAnswer: string
  expectedTools: string[]
  actualTools: string[]
  toolsPassed: boolean
  referenceSimilarity: number
  requiredTerms: Array<{ term: string; passed: boolean }>
  forbiddenTerms: Array<{ term: string; passed: boolean }>
  score: number
  passed: boolean
  error?: string
}

export type AiEvaluationCaseHistoryItem = {
  runId: number
  modelId: string
  status: AiEvaluationRun['status']
  createdAt: string
  completedAt: string | null
  result: AiEvaluationCaseResult
}

export type AiEvaluationRun = {
  id: number
  status: 'queued' | 'running' | 'completed' | 'failed'
  modelId: string
  caseIds: number[]
  totalCases: number
  completedCases: number
  score: number | null
  results: AiEvaluationCaseResult[]
  error: string | null
  startedAt: string | null
  completedAt: string | null
  createdAt: string
}

type Page<T> = { items: T[]; meta: { currentPage: number; lastPage: number; total: number } }
export type AiEvaluationSource = 'chat' | 'manual'

export async function listAiEvaluationCases(
  token: string | null,
  page = 1,
  name = '',
  question = '',
  source?: AiEvaluationSource
) {
  const query: Record<string, string | number> = { page, limit: 20 }
  if (name.trim()) query.name = name.trim()
  if (question.trim()) query.question = question.trim()
  if (source) query.source = source
  const response = await unwrapTuyau(
    tuyau.api.aiEvaluations.index({ query, headers: tuyauAuthHeaders(token) })
  )
  return readItem(response as unknown as Page<AiEvaluationCase>)
}

export async function createAiEvaluationCase(token: string | null, input: AiEvaluationCaseInput) {
  const response = await unwrapTuyau(
    tuyau.api.aiEvaluations.store({
      body: input as Parameters<typeof tuyau.api.aiEvaluations.store>[0]['body'],
      headers: tuyauAuthHeaders(token),
    })
  )
  return readItem(response as unknown as AiEvaluationCase)
}

export async function updateAiEvaluationCase(
  token: string | null,
  id: number,
  input: AiEvaluationCaseInput
) {
  const response = await unwrapTuyau(
    tuyau.api.aiEvaluations.update({
      params: { id },
      body: input as Parameters<typeof tuyau.api.aiEvaluations.update>[0]['body'],
      headers: tuyauAuthHeaders(token),
    })
  )
  return readItem(response as unknown as AiEvaluationCase)
}

export async function deleteAiEvaluationCase(token: string | null, id: number) {
  const response = await unwrapTuyau(
    tuyau.api.aiEvaluations.destroy({ params: { id }, headers: tuyauAuthHeaders(token) })
  )
  return readItem(response as unknown as { id: number; deleted: boolean })
}

export async function importAiEvaluationMessages(
  token: string | null,
  conversationId: number,
  messageIds: number[]
) {
  const response = await unwrapTuyau(
    tuyau.api.aiEvaluations.importConversation({
      body: { conversationId, messageIds },
      headers: tuyauAuthHeaders(token),
    })
  )
  return readItem(response as unknown as AiEvaluationCase)
}

export async function listAiEvaluationRuns(token: string | null, page = 1) {
  const response = await unwrapTuyau(
    tuyau.api.aiEvaluationRuns.runsIndex({
      query: { page, limit: 20 },
      headers: tuyauAuthHeaders(token),
    })
  )
  return readItem(response as unknown as Page<AiEvaluationRun>)
}

export async function listAiEvaluationCaseHistory(token: string | null, caseId: number, page = 1) {
  const response = await unwrapTuyau(
    tuyau.api.aiEvaluationRuns.caseHistory({
      params: { id: caseId },
      query: { page, limit: 20 },
      headers: tuyauAuthHeaders(token),
    })
  )
  return readItem(response as unknown as Page<AiEvaluationCaseHistoryItem>)
}

export async function startAiEvaluationRun(token: string | null, caseIds?: number[]) {
  const response = await unwrapTuyau(
    tuyau.api.aiEvaluationRuns.run({
      body: caseIds ? { caseIds } : {},
      headers: tuyauAuthHeaders(token),
    })
  )
  return readItem(response as unknown as AiEvaluationRun)
}

export async function getAiEvaluationRun(token: string | null, runId: number) {
  const response = await unwrapTuyau(
    tuyau.api.aiEvaluationRuns.showRun({
      params: { id: runId },
      headers: tuyauAuthHeaders(token),
    })
  )
  return readItem(response as unknown as AiEvaluationRun)
}

export function isAiEvaluationConflict(error: unknown) {
  return error instanceof ApiError && error.status === 409
}
