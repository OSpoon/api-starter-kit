import { readItem } from '@api-starter-kit/api-client/api-types'
import { tuyau, tuyauAuthHeaders, unwrapTuyau } from '@api-starter-kit/api-client/tuyau'

export interface DashboardTrendPoint {
  date: string
  count: number
}

export interface DashboardOverview {
  generatedAt: string
  activeUsers: number | null
  roles: number | null
  activeApiKeys: number | null
  knowledgeDocuments: number | null
  auditEvents: number | null
  aiModelCalls: number | null
  aiTokensUsed: number | null
  auditTrend: DashboardTrendPoint[] | null
  aiCallTrend: DashboardTrendPoint[] | null
}

export async function getDashboardOverview(token: string | null) {
  const response = await unwrapTuyau(
    tuyau.api.dashboard.overview({ headers: tuyauAuthHeaders(token) })
  )
  return readItem(response as unknown as DashboardOverview)
}
