import type { HttpContext } from '@adonisjs/core/http'
import encryption from '@adonisjs/core/services/encryption'

import {
  type AiAgentActionChangeSummary,
  type AiAgentActionDefinition,
  type AiAgentActionImpact,
  type AiAgentActionImplementation,
} from '#ai/core/ai_agent_action_contracts'
import { isRecord } from '#support/is_record'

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

export function integerArray(
  input: Record<string, unknown>,
  name: string,
  options?: { optional?: boolean; errorMessage?: string }
) {
  const value = input[name]
  if (value === undefined && options?.optional) return []
  if (
    !Array.isArray(value) ||
    value.some((id) => typeof id !== 'number' || !Number.isSafeInteger(id) || id <= 0)
  ) {
    throw new Error(options?.errorMessage ?? `${name} 无效`)
  }
  return value as number[]
}

export function record(input: Record<string, unknown>, name: string) {
  const value = input[name]
  if (!isRecord(value)) throw new Error(`${name} 无效`)
  return value
}

export function decryptActionArguments(
  encryptedArguments: string,
  errorMessage: string
): Record<string, unknown> {
  try {
    const decrypted = encryption.decrypt<string>(encryptedArguments)
    if (!decrypted) throw new Error()
    const parsed: unknown = JSON.parse(decrypted)
    if (!isRecord(parsed)) throw new Error()
    return parsed
  } catch {
    throw new Error(errorMessage)
  }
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
