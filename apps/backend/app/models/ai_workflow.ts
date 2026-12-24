import { BaseModel, column } from '@adonisjs/lucid/orm'
import type { DateTime } from 'luxon'

export type WorkflowNodeType =
  | 'start'
  | 'llm'
  | 'tool'
  | 'transform'
  | 'condition'
  | 'loop'
  | 'fail'
  | 'confirm'
  | 'end'

export interface WorkflowInputField {
  key: string
  label: string
  type: 'string' | 'number' | 'boolean' | 'json'
  required?: boolean
  defaultValue?: string
  description?: string
}

export interface WorkflowNode {
  id: string
  type: WorkflowNodeType
  label?: string
  position: { x: number; y: number }
  data: Record<string, unknown>
}

export interface WorkflowEdge {
  id: string
  source: string
  target: string
  sourceHandle?: string | null
  targetHandle?: string | null
  label?: string
  condition?: string
}

export interface WorkflowGraph {
  nodes: WorkflowNode[]
  edges: WorkflowEdge[]
  viewport?: { x: number; y: number; zoom: number }
}

export default class AiWorkflow extends BaseModel {
  static table = 'ai_workflows'

  @column({ isPrimary: true })
  declare id: number

  @column()
  declare userId: number | null

  @column()
  declare isBuiltin: boolean

  @column()
  declare code: string

  @column()
  declare name: string

  @column()
  declare description: string | null

  @column()
  declare status: 'enabled' | 'disabled'

  @column()
  declare version: number

  @column()
  declare publishedVersion: number | null

  @column({
    prepare: (value: WorkflowGraph) => JSON.stringify(value),
    consume: (value: unknown): WorkflowGraph => {
      if (typeof value === 'string') return JSON.parse(value) as WorkflowGraph
      return (value as WorkflowGraph) ?? { nodes: [], edges: [] }
    },
  })
  declare graph: WorkflowGraph

  @column({
    prepare: (value: WorkflowGraph | null) => (value ? JSON.stringify(value) : null),
    consume: (value: unknown): WorkflowGraph | null => {
      if (!value) return null
      if (typeof value === 'string') return JSON.parse(value) as WorkflowGraph
      return value as WorkflowGraph
    },
  })
  declare publishedGraph: WorkflowGraph | null

  @column.dateTime()
  declare publishedAt: DateTime | null

  @column.dateTime({ autoCreate: true })
  declare createdAt: DateTime

  @column.dateTime({ autoCreate: true, autoUpdate: true })
  declare updatedAt: DateTime

  @column.dateTime()
  declare deletedAt: DateTime | null
}
