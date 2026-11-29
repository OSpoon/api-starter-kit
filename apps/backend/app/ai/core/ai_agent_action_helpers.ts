import type { HttpContext } from '@adonisjs/core/http'

import {
  type AiAgentActionChangeSummary,
  type AiAgentActionDefinition,
  type AiAgentActionImpact,
  type AiAgentActionImplementation,
} from '#ai/core/ai_agent_action_contracts'

export function defineAiAgentAction(
  implementation: AiAgentActionImplementation,
  metadata: {
    impact: AiAgentActionImpact
    summarize: (payload: Record<string, unknown>) => AiAgentActionChangeSummary
  }
): AiAgentActionDefinition {
  return { ...implementation, ...metadata }
}

export function getAiAgentActor(ctx: HttpContext) {
  return ctx.integrationUser ?? ctx.auth.getUserOrFail()
}

export function integer(input: Record<string, unknown>, name: string) {
  const value = input[name]
  const parsed =
    typeof value === 'number'
      ? value
      : typeof value === 'string' && value.trim() !== ''
        ? Number(value.trim())
        : Number.NaN
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(`${name} 无效`)
  }
  return parsed
}

export function string(input: Record<string, unknown>, name: string, maxLength?: number) {
  const value = input[name]
  if (
    typeof value !== 'string' ||
    !value.trim() ||
    (maxLength !== undefined && value.trim().length > maxLength)
  ) {
    throw new Error(`${name} 无效`)
  }
  return value.trim()
}

export function summaryValue(payload: Record<string, unknown>, key: string) {
  const value = payload[key]
  if (Array.isArray(value)) return value.join(', ')
  if (value === null || value === undefined || value === '') return 'not_set'
  return String(value)
}
