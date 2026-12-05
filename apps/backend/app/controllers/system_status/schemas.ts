import type { ApiSchema } from '../../openapi/response_schemas.js'

export const systemStatusSchemas: { show: ApiSchema; aiOverview: ApiSchema } = {
  show: {
    type: 'object',
    required: [
      'cpu',
      'memory',
      'disks',
      'diskCollectionAvailable',
      'runtime',
      'imBots',
      'updatedAt',
    ],
    properties: {
      cpu: {
        type: 'object',
        required: [
          'averagePercent',
          'perCorePercent',
          'logicalCores',
          'physicalCores',
          'loadAverage',
        ],
        properties: {
          averagePercent: { type: 'integer', nullable: true },
          perCorePercent: { type: 'array', items: { type: 'integer', nullable: true } },
          logicalCores: { type: 'integer' },
          physicalCores: { type: 'integer', nullable: true },
          loadAverage: { type: 'array', items: { type: 'number' } },
        },
      },
      memory: {
        type: 'object',
        required: ['usedPercent', 'usedGb', 'totalGb', 'availableGb'],
        properties: {
          usedPercent: { type: 'integer' },
          usedGb: { type: 'number' },
          totalGb: { type: 'number' },
          availableGb: { type: 'number' },
        },
      },
      disks: {
        type: 'array',
        items: {
          type: 'object',
          required: ['mount', 'usedPercent', 'usedBytes', 'totalBytes'],
          properties: {
            mount: { type: 'string' },
            usedPercent: { type: 'number' },
            usedBytes: { type: 'number' },
            totalBytes: { type: 'number' },
          },
        },
      },
      diskCollectionAvailable: { type: 'boolean' },
      runtime: {
        type: 'object',
        required: [
          'activeHandles',
          'pid',
          'uptimeSeconds',
          'rssMb',
          'heapUsedMb',
          'heapTotalMb',
          'nodeVersion',
          'v8Version',
          'platform',
          'osVersion',
        ],
        properties: {
          activeHandles: { type: 'integer', nullable: true },
          pid: { type: 'integer' },
          uptimeSeconds: { type: 'integer' },
          rssMb: { type: 'integer' },
          heapUsedMb: { type: 'integer' },
          heapTotalMb: { type: 'integer' },
          nodeVersion: { type: 'string' },
          v8Version: { type: 'string' },
          platform: { type: 'string' },
          osVersion: { type: 'string' },
        },
      },
      imBots: {
        type: 'array',
        items: {
          type: 'object',
          required: ['channel', 'status', 'pid', 'startedAt', 'lastHeartbeatAt'],
          properties: {
            channel: { type: 'string', enum: ['wecom', 'feishu', 'dingtalk'] },
            status: { type: 'string', enum: ['online', 'offline'] },
            pid: { type: 'integer', nullable: true },
            startedAt: { type: 'string', nullable: true, format: 'date-time' },
            lastHeartbeatAt: { type: 'string', nullable: true, format: 'date-time' },
          },
        },
      },
      updatedAt: { type: 'string', format: 'date-time' },
    },
  },
  aiOverview: {
    type: 'object',
    required: [
      'period',
      'periodStart',
      'periodEnd',
      'totalTokens',
      'modelCalls',
      'estimatedCostUsd',
      'pricingSource',
      'unpricedModelCount',
    ],
    properties: {
      period: { type: 'string', enum: ['current_month'] },
      periodStart: { type: 'string', format: 'date-time' },
      periodEnd: { type: 'string', format: 'date-time' },
      totalTokens: { type: 'integer' },
      modelCalls: { type: 'integer' },
      estimatedCostUsd: { type: 'number', nullable: true },
      pricingSource: { type: 'string', enum: ['models.dev', 'mixed', 'unavailable'] },
      unpricedModelCount: { type: 'integer' },
    },
  },
}
