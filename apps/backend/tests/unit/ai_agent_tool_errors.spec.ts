import { test } from '@japa/runner'

import {
  isAiAgentTerminalToolResult,
  isRecoverableAiAgentReadToolError,
  sanitizeAiAgentToolErrorMessage,
} from '#ai/core/ai_agent_tool_errors'

test.group('AI agent read tool errors', () => {
  test('sanitizes and bounds tool error messages for display', ({ assert }) => {
    assert.equal(
      sanitizeAiAgentToolErrorMessage('Request failed. Bearer abc token="secret-value"'),
      'Request failed. Bearer [redacted] token="[redacted]"'
    )
    assert.lengthOf(sanitizeAiAgentToolErrorMessage('x'.repeat(300)) ?? '', 240)
    assert.isUndefined(sanitizeAiAgentToolErrorMessage('\nNo detail'))
  })

  test('allows the agent to recover from a read failure', ({ assert }) => {
    const output = { kind: 'action_error', code: 'failed', message: 'temporary failure' }

    assert.isTrue(isRecoverableAiAgentReadToolError('openapi_get_get_api_v1_system_users', output))
    assert.isFalse(isAiAgentTerminalToolResult('openapi_get_get_api_v1_system_users', output))
  })

  test('keeps permission denials terminal but allows write errors to recover', ({ assert }) => {
    assert.isFalse(
      isRecoverableAiAgentReadToolError('openapi_get_get_api_v1_system_users', {
        kind: 'action_error',
        code: 'permission_denied',
      })
    )
    assert.isTrue(
      isAiAgentTerminalToolResult('openapi_get_get_api_v1_system_users', {
        kind: 'action_error',
        code: 'permission_denied',
      })
    )
    assert.isFalse(
      isAiAgentTerminalToolResult('system_management_change', {
        kind: 'action_error',
        code: 'failed',
      })
    )
  })
})
