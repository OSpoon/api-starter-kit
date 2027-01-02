import env from '#start/env'

export const aiAgentThinkingLevels = [
  'off',
  'minimal',
  'low',
  'medium',
  'high',
  'xhigh',
  'max',
] as const
export type AiAgentThinkingLevel = (typeof aiAgentThinkingLevels)[number]

export function getAiAgentModelName() {
  return 'runtime'
}

export function getAiAgentSummarizationOptions() {
  return {
    enabled: env.get('AI_AGENT_CONTEXT_SUMMARY_ENABLED') ?? true,
    keepRecentTokens: Math.max(
      128,
      Math.floor(env.get('AI_AGENT_CONTEXT_KEEP_RECENT_TOKENS') ?? 6000)
    ),
  }
}

export function getAiRequestTimeout() {
  // Matches LLM_REQUEST_TIMEOUT_MS in #services/llm_configuration_service without
  // pulling database/encryption service dependencies into config/validator modules.
  return 180_000
}
