import { ApiError } from '@api-starter-kit/api-client/api'
import { readItem } from '@api-starter-kit/api-client/api-types'
import { tuyau, tuyauAuthHeaders, unwrapTuyau } from '@api-starter-kit/api-client/tuyau'

export type AiAutomationScheduleKind = 'once' | 'daily' | 'weekdays' | 'weekly' | 'cron'
export type AiAutomationWebhookType = 'generic' | 'wecom'
export type AiAutomationSchedule = {
  kind: AiAutomationScheduleKind
  cron: string | null
  at: string | null
  time: string | null
  weekday: number | null
  timezone: string
}

export type AiAutomation = {
  id: number
  name: string
  prompt: string
  workflowId: number | null
  schedule: AiAutomationSchedule
  nextRunAt: string | null
  enabled: boolean
  webhookConfigured: boolean
  webhookUrl: string | null
  webhookType: AiAutomationWebhookType
  createdAt: string
  updatedAt: string
}

export type AiAutomationInput = {
  name: string
  prompt: string
  workflowId?: number | null
  schedule: { cron: string }
  webhookType?: AiAutomationWebhookType
  webhookUrl?: string | null
}

export type AiAutomationRun = {
  id: number
  automationId: number | null
  automationName: string
  triggerKind: 'scheduled' | 'manual'
  status: 'queued' | 'running' | 'completed' | 'failed' | 'cancelled'
  scheduledFor: string
  startedAt: string | null
  completedAt: string | null
  attemptCount: number
  summary: string | null
  error: string | null
  deliveryResults: Partial<Record<'webhook', { status: 'sent' | 'failed'; error?: string }>>
  createdAt: string
}

type Page<T> = { items: T[]; meta: { currentPage: number; lastPage: number; total: number } }
type AiAutomationFilters = { name?: string; schedule?: string }
export type AutomationListItem = AiAutomation & {
  latestRun: Pick<AiAutomationRun, 'id' | 'status' | 'createdAt'> | null
}
type AutomationDetails = {
  automation: AiAutomation
  runs: Page<AiAutomationRun>
}

export async function listAiAutomations(
  token: string | null,
  page = 1,
  filters: AiAutomationFilters = {}
) {
  const query: Record<string, string | number> = { page, limit: 20 }
  if (filters.name?.trim()) query.name = filters.name.trim()
  if (filters.schedule?.trim()) query.schedule = filters.schedule.trim()
  const response = await unwrapTuyau(
    tuyau.api.aiAutomations.index({ query, headers: tuyauAuthHeaders(token) })
  )
  return readItem(response as unknown as Page<AutomationListItem>)
}

export async function createAiAutomation(token: string | null, input: AiAutomationInput) {
  const response = await unwrapTuyau(
    tuyau.api.aiAutomationManagement.store({
      body: input as Parameters<typeof tuyau.api.aiAutomationManagement.store>[0]['body'],
      headers: tuyauAuthHeaders(token),
    })
  )
  return readItem(response as unknown as AiAutomation)
}

export async function previewAiAutomationSchedule(token: string | null, cron: string) {
  const response = await unwrapTuyau(
    tuyau.api.aiAutomations.preview({
      body: { cron },
      headers: tuyauAuthHeaders(token),
    })
  )
  return readItem(response as unknown as { times: string[] })
}

export async function updateAiAutomation(
  token: string | null,
  id: number,
  input: AiAutomationInput & { enabled: boolean }
) {
  const response = await unwrapTuyau(
    tuyau.api.aiAutomationManagement.update({
      params: { id },
      body: input as Parameters<typeof tuyau.api.aiAutomationManagement.update>[0]['body'],
      headers: tuyauAuthHeaders(token),
    })
  )
  return readItem(response as unknown as AiAutomation)
}

export async function setAiAutomationEnabled(token: string | null, id: number, enabled: boolean) {
  const response = await unwrapTuyau(
    tuyau.api.aiAutomationManagement.setEnabled({
      params: { id },
      body: { enabled },
      headers: tuyauAuthHeaders(token),
    })
  )
  return readItem(response as unknown as AiAutomation)
}

export async function deleteAiAutomation(token: string | null, id: number) {
  const response = await unwrapTuyau(
    tuyau.api.aiAutomationManagement.destroy({
      params: { id },
      headers: tuyauAuthHeaders(token),
    })
  )
  return readItem(response as unknown as { id: number; deleted: boolean })
}

export async function runAiAutomationNow(token: string | null, id: number) {
  const response = await unwrapTuyau(
    tuyau.api.aiAutomationRuns.runNow({
      params: { id },
      headers: tuyauAuthHeaders(token),
    })
  )
  return readItem(response as unknown as AiAutomationRun)
}

export async function getAiAutomation(token: string | null, id: number, page = 1) {
  const response = await unwrapTuyau(
    tuyau.api.aiAutomationRuns.show({
      params: { id },
      query: { page, limit: 20 },
      headers: tuyauAuthHeaders(token),
    })
  )
  return readItem(response as unknown as AutomationDetails)
}

export function isAiAutomationConflict(error: unknown) {
  return error instanceof ApiError && error.status === 409
}
