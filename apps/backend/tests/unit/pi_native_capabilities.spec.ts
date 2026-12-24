import type { AiChatExtensionUiRequest } from '@api-starter-kit/ai-chat-contract'
import { test } from '@japa/runner'

import {
  createHeadlessExtensionUIContext,
  type ExtensionUiNotification,
} from '#ai/agent/pi/extension_ui_context'
import { createSandboxedBashOperations } from '#ai/agent/pi/sandbox_bash'
import {
  createAiAgentExtensionUiRequest,
  releaseAiAgentConversation,
  resolveAiAgentExtensionUiRequest,
} from '#ai/runtime/ai_agent_run_registry'

test.group('Pi native extension UI and sandboxed bash', () => {
  test('forwards notifications and fails closed on interactive dialogs', async ({ assert }) => {
    const events: ExtensionUiNotification[] = []
    const ui = createHeadlessExtensionUIContext((event) => events.push(event))

    ui.notify('hello', 'warning')
    ui.setStatus('job', 'running')
    ui.setWorkingMessage('working...')
    assert.isUndefined(await ui.select('Pick one', ['a', 'b']))
    assert.isFalse(await ui.confirm('Proceed?', 'Sure?'))
    assert.isUndefined(await ui.input('Token', 'enter token'))

    assert.deepEqual(events, [
      { kind: 'notify', message: 'hello', level: 'warning' },
      { kind: 'status', key: 'job', text: 'running' },
      { kind: 'working_message', message: 'working...' },
      { kind: 'dialog_unsupported', method: 'select', title: 'Pick one' },
      { kind: 'dialog_unsupported', method: 'confirm', title: 'Proceed?' },
      { kind: 'dialog_unsupported', method: 'input', title: 'Token' },
    ])
  })

  test('exposes Pi-native BashOperations backed by sandbox-runtime', ({ assert }) => {
    const ops = createSandboxedBashOperations({ timeoutMs: 5_000 })
    assert.isFunction(ops.exec)
  })

  test('round-trips interactive extension UI dialogs with user isolation and cancel cleanup', async ({
    assert,
  }) => {
    const emitted: AiChatExtensionUiRequest[] = []
    const ui = createHeadlessExtensionUIContext(undefined, (request, signal) =>
      createAiAgentExtensionUiRequest({
        conversationId: 77,
        userId: 101,
        request,
        onRequest: (payload) => emitted.push(payload),
        signal,
      })
    )

    const confirmPromise = ui.confirm('Deploy?', 'Ship to production?')
    const confirmReq = emitted[0]!
    assert.equal(confirmReq.method, 'confirm')
    // Another user cannot resolve this conversation's dialog.
    assert.isFalse(resolveAiAgentExtensionUiRequest(77, 999, confirmReq.requestId, true))
    assert.isTrue(resolveAiAgentExtensionUiRequest(77, 101, confirmReq.requestId, true))
    assert.isTrue(await confirmPromise)

    const selectPromise = ui.select('Choose env', ['staging', 'prod'])
    const selectReq = emitted[1]!
    assert.isTrue(resolveAiAgentExtensionUiRequest(77, 101, selectReq.requestId, 'staging'))
    assert.equal(await selectPromise, 'staging')

    const inputPromise = ui.input('Reason', 'why?')
    // Releasing the conversation fails closed without hanging.
    releaseAiAgentConversation(77, 101)
    assert.isUndefined(await inputPromise)
  })
})
