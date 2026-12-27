export function aiRisk(risk) {
  return { 'x-ai-risk': risk }
}

export function requiresManualApproval(method, risk) {
  if (method === 'GET') return risk !== undefined && risk !== 'standard'
  return !['POST', 'PUT', 'PATCH'].includes(method) || risk !== 'standard'
}

export function canAutoApprove(confirmation) {
  const { action, targetType, targetSummary } = confirmation
  if (action !== 'call_builtin_tool') return false
  if (targetType === 'openapi_operation')
    return !requiresManualApproval(targetSummary?.method, targetSummary?.aiRisk)
  return (
    targetType === 'agent_tool' &&
    (targetSummary?.name === 'search_knowledge_catalog' ||
      targetSummary?.name === 'search_knowledge')
  )
}
