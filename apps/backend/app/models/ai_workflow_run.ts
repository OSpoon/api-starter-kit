import { BaseModel, column } from '@adonisjs/lucid/orm'
import type { DateTime } from 'luxon'

export interface WorkflowTraceEntry {
  nodeId: string
  nodeType: string
  label: string
  status: 'completed' | 'suspended' | 'failed'
  startedAt: string
  completedAt: string
  durationMs?: number
  input?: unknown
  output?: unknown
  error?: string
  retries?: number
  usage?: {
    promptTokens: number
    completionTokens: number
    totalTokens: number
  }
}

export default class AiWorkflowRun extends BaseModel {
  static table = 'ai_workflow_runs'

  @column({ isPrimary: true })
  declare id: number

  @column()
  declare workflowId: number | null

  @column()
  declare userId: number

  @column()
  declare workflowName: string

  @column()
  declare status:
    | 'running'
    | 'waiting_confirmation'
    | 'completed'
    | 'failed'
    | 'cancelled'
    | 'expired'

  @column()
  declare workflowVersion: number | null

  @column()
  declare promptTokens: number

  @column()
  declare completionTokens: number

  @column()
  declare totalTokens: number

  @column()
  declare durationMs: number | null

  @column()
  declare currentNodeId: string | null

  @column({
    prepare: (value: Record<string, unknown>) => JSON.stringify(value),
    consume: (value: unknown) =>
      typeof value === 'string'
        ? (JSON.parse(value) as Record<string, unknown>)
        : ((value as Record<string, unknown>) ?? {}),
  })
  declare input: Record<string, unknown>

  @column({
    prepare: (value: Record<string, unknown>) => JSON.stringify(value),
    consume: (value: unknown) =>
      typeof value === 'string'
        ? (JSON.parse(value) as Record<string, unknown>)
        : ((value as Record<string, unknown>) ?? {}),
  })
  declare state: Record<string, unknown>

  @column({
    prepare: (value: WorkflowTraceEntry[]) => JSON.stringify(value),
    consume: (value: unknown) =>
      typeof value === 'string'
        ? (JSON.parse(value) as WorkflowTraceEntry[])
        : ((value as WorkflowTraceEntry[]) ?? []),
  })
  declare trace: WorkflowTraceEntry[]

  @column()
  declare output: string | null

  @column()
  declare error: string | null

  @column.dateTime()
  declare startedAt: DateTime

  @column.dateTime()
  declare completedAt: DateTime | null

  @column.dateTime({ autoCreate: true })
  declare createdAt: DateTime

  @column.dateTime({ autoCreate: true, autoUpdate: true })
  declare updatedAt: DateTime
}
