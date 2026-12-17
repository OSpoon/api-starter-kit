import { BaseModel, column } from '@adonisjs/lucid/orm'
import type { DateTime } from 'luxon'

import type { WorkflowGraph } from '#models/ai_workflow'

export default class AiWorkflowVersion extends BaseModel {
  static table = 'ai_workflow_versions'

  @column({ isPrimary: true })
  declare id: number

  @column()
  declare workflowId: number

  @column()
  declare version: number

  @column({
    prepare: (value: WorkflowGraph) => JSON.stringify(value),
    consume: (value: unknown): WorkflowGraph => {
      if (typeof value === 'string') return JSON.parse(value) as WorkflowGraph
      return (value as WorkflowGraph) ?? { nodes: [], edges: [] }
    },
  })
  declare graph: WorkflowGraph

  @column()
  declare note: string | null

  @column()
  declare createdBy: number | null

  @column.dateTime({ autoCreate: true })
  declare createdAt: DateTime
}
