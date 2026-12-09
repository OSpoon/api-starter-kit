import type { AiChatUsageSummary } from '@/features/ai/api'

export const USAGE_RECEIPT_REQUEST_EVENT = 'assistant:open-usage-receipt'
export const USAGE_RECEIPT_FAILED_EVENT = 'assistant:usage-receipt-open-failed'
export const USAGE_RECEIPT_UPDATED_EVENT = 'assistant:usage-receipt-update'

export interface UsageReceiptPayload {
  title: string
  ownerName: string
  ownerInitials: string
  usage: AiChatUsageSummary | null
  openSeq?: number
}
