import type { ImChannel } from '@api-starter-kit/api-client/account'
import { readItem } from '@api-starter-kit/api-client/api-types'
import { tuyau, tuyauAuthHeaders, unwrapTuyau } from '@api-starter-kit/api-client/tuyau'

export interface SystemStatus {
  cpu: {
    averagePercent: number | null
    perCorePercent: Array<number | null>
    logicalCores: number
    physicalCores: number | null
    loadAverage: number[]
  }
  memory: { usedPercent: number; usedGb: number; totalGb: number; availableGb: number }
  disks: Array<{ mount: string; usedPercent: number; usedBytes: number; totalBytes: number }>
  diskCollectionAvailable: boolean
  runtime: {
    activeHandles: number | null
    pid: number
    uptimeSeconds: number
    rssMb: number
    heapUsedMb: number
    heapTotalMb: number
    nodeVersion: string
    v8Version: string
    platform: string
    osVersion: string
  }
  imBots: Array<{
    channel: ImChannel
    status: 'online' | 'offline'
    pid: number | null
    startedAt: string | null
    lastHeartbeatAt: string | null
  }>
  updatedAt: string
}

export async function getSystemStatus(token: string | null) {
  const response = await unwrapTuyau(
    tuyau.api.systemStatus.show({ headers: tuyauAuthHeaders(token) })
  )
  return readItem(response as unknown as SystemStatus)
}
