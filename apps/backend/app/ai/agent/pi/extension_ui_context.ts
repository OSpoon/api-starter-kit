import type { AiChatExtensionUiRequest } from '@api-starter-kit/ai-chat-contract'
import type { ExtensionUIContext } from '@earendil-works/pi-coding-agent'

export type ExtensionUiNotification =
  | { kind: 'notify'; message: string; level: 'info' | 'warning' | 'error' }
  | { kind: 'status'; key: string; text: string | undefined }
  | { kind: 'working_message'; message: string | undefined }
  | { kind: 'dialog_unsupported'; method: 'select' | 'confirm' | 'input'; title: string }

export type ExtensionUiDialogHandler = (
  request: Omit<AiChatExtensionUiRequest, 'requestId'>,
  signal?: AbortSignal
) => Promise<string | boolean | undefined>

/**
 * Headless / SSE-friendly `ExtensionUIContext` for Pi extensions running inside
 * the backend server. Notifications and status updates are forwarded to the
 * caller callback; blocking dialogs delegate to `onDialog` when provided and
 * otherwise fail closed (`undefined` / `false`).
 */
export function createHeadlessExtensionUIContext(
  onEvent?: (event: ExtensionUiNotification) => void,
  onDialog?: ExtensionUiDialogHandler
): ExtensionUIContext {
  const noop = () => undefined
  const noopUnsubscribe = () => noop
  let editorText = ''

  return {
    async select(title, options, opts) {
      if (onDialog) {
        const result = await onDialog(
          { method: 'select', title, options, timeoutMs: opts?.timeout },
          opts?.signal
        )
        return typeof result === 'string' ? result : undefined
      }
      onEvent?.({ kind: 'dialog_unsupported', method: 'select', title })
      return undefined
    },
    async confirm(title, message, opts) {
      if (onDialog) {
        const result = await onDialog(
          { method: 'confirm', title, message, timeoutMs: opts?.timeout },
          opts?.signal
        )
        return result === true
      }
      onEvent?.({ kind: 'dialog_unsupported', method: 'confirm', title })
      return false
    },
    async input(title, placeholder, opts) {
      if (onDialog) {
        const result = await onDialog(
          { method: 'input', title, placeholder, timeoutMs: opts?.timeout },
          opts?.signal
        )
        return typeof result === 'string' ? result : undefined
      }
      onEvent?.({ kind: 'dialog_unsupported', method: 'input', title })
      return undefined
    },
    notify(message, type = 'info') {
      onEvent?.({ kind: 'notify', message, level: type })
    },
    onTerminalInput: noopUnsubscribe,
    setStatus(key, text) {
      onEvent?.({ kind: 'status', key, text })
    },
    setWorkingMessage(message) {
      onEvent?.({ kind: 'working_message', message })
    },
    setWorkingVisible: noop,
    setWorkingIndicator: noop,
    setHiddenThinkingLabel: noop,
    setWidget: noop,
    setFooter: noop,
    setHeader: noop,
    setTitle: noop,
    async custom() {
      return undefined as never
    },
    pasteToEditor(text) {
      editorText += text
    },
    setEditorText(text) {
      editorText = text
    },
    getEditorText() {
      return editorText
    },
    async editor() {
      return undefined
    },
    setEditorComponent: noop,
    getEditorComponent() {
      return undefined
    },
    addAutocompleteProvider: noopUnsubscribe,
    get theme() {
      return undefined as never
    },
    getAllThemes() {
      return []
    },
    getTheme() {
      return undefined
    },
    setTheme() {
      return { success: false, error: 'Themes are not supported in backend mode' }
    },
    getToolsExpanded() {
      return false
    },
    setToolsExpanded: noop,
  }
}
