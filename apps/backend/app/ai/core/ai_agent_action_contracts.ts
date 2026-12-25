import type { HttpContext } from '@adonisjs/core/http'
import { z } from 'zod'

import type AiAgentConfirmation from '#models/ai_agent_confirmation'

export const aiAgentActionNames = [
  'reset_user_password',
  'create_user',
  'disable_user',
  'enable_user',
  'update_user',
  'delete_user',
  'create_role',
  'update_role',
  'delete_role',
  'call_builtin_tool',
  'call_mcp_tool',
  'resume_ai_workflow_run',
] as const

export type AiAgentActionName = (typeof aiAgentActionNames)[number]

export const genericProposalActionNames = [
  'reset_user_password',
  'create_user',
  'disable_user',
  'enable_user',
  'update_user',
  'delete_user',
  'create_role',
  'update_role',
  'delete_role',
] as const satisfies readonly AiAgentActionName[]

export const channelProposalActionNames = [
  'disable_user',
  'enable_user',
  'update_user',
  'delete_user',
  'create_role',
  'update_role',
  'delete_role',
] as const satisfies readonly AiAgentActionName[]

export type AiAgentActionPreparation = {
  targetType: string
  targetId: string
  targetSummary: Record<string, unknown>
  payload: Record<string, unknown>
}

export type AiAgentActionImpact = 'standard' | 'destructive'

export type AiAgentActionChangeSummary = Array<{ field: string; value: string }>

export type AiAgentActionDefinition = {
  permission: string
  impact: AiAgentActionImpact
  prepare: (
    input: Record<string, unknown>,
    actorUserId: number
  ) => Promise<AiAgentActionPreparation>
  execute: (input: {
    confirmation: AiAgentConfirmation
    ctx: HttpContext
    signal?: AbortSignal
  }) => Promise<Record<string, unknown> | void>
  summarize: (payload: Record<string, unknown>) => AiAgentActionChangeSummary
}

export type AiAgentActionImplementation = Omit<AiAgentActionDefinition, 'impact' | 'summarize'>

export const aiAgentChangeSchema = z.object({
  action: z.enum(genericProposalActionNames),
  input: z
    .record(z.unknown())
    .refine((value) => Object.keys(value).length > 0, '受控操作缺少必要参数'),
})

export const channelAiAgentChangeSchema = z.object({
  action: z.enum(channelProposalActionNames),
  input: z
    .record(z.unknown())
    .refine((value) => Object.keys(value).length > 0, '受控操作缺少必要参数'),
})
