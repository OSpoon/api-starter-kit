export declare function aiRisk(risk: 'standard' | 'sensitive'): {
  'x-ai-risk': 'standard' | 'sensitive'
}
export declare function requiresManualApproval(method: unknown, risk: unknown): boolean

export declare function canAutoApprove(confirmation: {
  action: string
  targetType: string | null
  targetSummary: Record<string, unknown> | null
}): boolean
