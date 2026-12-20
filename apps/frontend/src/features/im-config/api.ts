import { apiRequest } from '@api-starter-kit/api-client/api'
import type { ApiEnvelope } from '@api-starter-kit/api-client/api-types'
import { readItem } from '@api-starter-kit/api-client/api-types'
import { tuyau, tuyauAuthHeaders, unwrapTuyau } from '@api-starter-kit/api-client/tuyau'

export type ImBotChannel = 'wecom' | 'feishu' | 'dingtalk'

export interface ImBot {
  id: number
  name: string
  channel: ImBotChannel
  identifier: string | null
  endpoint: string | null
  cardTemplateId: string | null
  streamingCardTemplateId: string | null
  enabled: boolean
  secretConfigured: boolean
  updatedAt: string | null
}

export interface ImBotInput {
  name: string
  channel?: ImBotChannel
  identifier: string
  secret?: string
  endpoint?: string
  cardTemplateId?: string
  streamingCardTemplateId?: string
}

export interface ImBotPage {
  items: ImBot[]
  meta: { currentPage: number; lastPage: number; total: number }
}

export async function listImBots(
  token: string | null,
  page: number,
  search: string,
  limit = 20,
  channels?: ImBotChannel[]
) {
  const query: Record<string, string | number> = { page, limit }
  if (search) query.search = search
  if (channels?.length) query.channels = channels.join(',')
  const response = await unwrapTuyau(
    tuyau.api.imConfigurations.index({ query, headers: tuyauAuthHeaders(token) })
  )
  return readItem(response as unknown as ApiEnvelope<ImBotPage>)
}

export async function createImBot(token: string | null, payload: ImBotInput) {
  const response = await unwrapTuyau(
    tuyau.api.imConfigurations.store({
      body: payload as Parameters<typeof tuyau.api.imConfigurations.store>[0]['body'],
      headers: tuyauAuthHeaders(token),
    })
  )
  return readItem(response as unknown as ApiEnvelope<ImBot>)
}

export async function updateImBot(
  token: string | null,
  id: number,
  payload: Partial<ImBotInput> & { enabled?: boolean }
) {
  return readItem(
    await apiRequest<ApiEnvelope<ImBot>>(tuyau.urlFor('im_configurations.update', { id }), {
      method: 'PUT',
      token,
      body: JSON.stringify(payload),
    })
  )
}
