import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { createI18n } from 'vue-i18n'

import { resolveAiChatAttachmentImageNodes } from '@api-starter-kit/ai-chat-contract/attachment-image'
import * as api from '@api-starter-kit/ai-chat/api'
import { useAiChatVoiceRecorder } from '@api-starter-kit/ai-chat/composables/useAiChatVoiceRecorder'

vi.mock('@api-starter-kit/api-client/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@api-starter-kit/api-client/api')>()),
  apiFetchRaw: vi.fn(),
}))

vi.mock('@api-starter-kit/ai-chat/api', async (importOriginal) => {
  const actual = await importOriginal<typeof api>()
  return {
    ...actual,
    getAiChatMessageImage: vi.fn(),
  }
})

const toggleRecordingMock = vi.fn()
const cancelRecordingMock = vi.fn()

vi.mock('@api-starter-kit/ai-chat/composables/useAiChatVoiceRecorder', () => ({
  useAiChatVoiceRecorder: vi.fn(() => ({
    isRecording: ref(true),
    isPreparingRecording: ref(false),
    waveformHeights: ref(Array.from({ length: 56 }, () => 12)),
    toggleRecording: toggleRecordingMock,
    cancelRecording: cancelRecordingMock,
  })),
}))

import AiChatComposer from '@api-starter-kit/ai-chat/components/AiChatComposer.vue'
import AiChatMessageItem from '@api-starter-kit/ai-chat/components/AiChatMessageItem.vue'
import { apiFetchRaw } from '@api-starter-kit/api-client/api'

const i18n = createI18n({
  legacy: false,
  locale: 'en',
  messages: {
    en: {
      ai_chat: {
        voice: {
          send: 'Send voice',
          stop: 'Stop recording',
          cancel: 'Cancel recording',
          recording: 'Recording',
          transcribing: 'Transcribing',
          start: 'Start voice',
        },
        image: {
          preview: 'Image preview',
          open_preview: 'Open preview',
          load_failed: 'Image load failed',
        },
        pdf: {
          attach: 'Attach file',
          consent_title: 'Consent',
          consent_description: 'Desc',
          consent_confirm: 'Confirm',
        },
        input_placeholder: 'Type a message',
        response_disclaimer: 'Disclaimer',
        copy_message: 'Copy',
        retry_message: 'Retry',
        waiting: 'Waiting',
      },
      common: { cancel: 'Cancel' },
    },
  },
})

function sseResponse(frames: string[]) {
  const encoder = new TextEncoder()
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const frame of frames) {
        controller.enqueue(encoder.encode(frame))
      }
      controller.close()
    },
  })
  return new Response(stream, { status: 200, headers: { 'content-type': 'text/event-stream' } })
}

beforeEach(() => {
  setActivePinia(createPinia())
  toggleRecordingMock.mockReset()
  cancelRecordingMock.mockReset()
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('AI chat health check regression fixes', () => {
  it('prevents SSE JSON type spoofing and ignores malformed frames', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.mocked(apiFetchRaw).mockResolvedValue(
      sseResponse([
        'event: delta\ndata: {bad-json\n\n',
        'event: delta\ndata: {"type":"done","content":"hi"}\n\n',
        'event: done\ndata: {"conversation":{"id":1},"message":{"id":2},"confirmations":[]}\n\n',
      ])
    )

    const events: api.AiChatStreamEvent[] = []
    await api.streamAiChatMessage('tok', 1, 'hello', (event) => {
      events.push(event)
    })

    expect(warnSpy).toHaveBeenCalledTimes(1)
    expect(events[0]?.type).toBe('delta')
    expect((events[0] as { content?: string })?.content).toBe('hi')
    expect(events[1]?.type).toBe('done')
  })

  it('wires voice Send button click to stop and submit recording', async () => {
    const wrapper = mount(AiChatComposer, {
      props: {
        open: true,
        resetKey: 0,
      },
      global: { plugins: [i18n] },
    })

    expect(useAiChatVoiceRecorder).toHaveBeenCalled()
    await wrapper.get('button[aria-label="Send voice"]').trigger('click')
    expect(toggleRecordingMock).toHaveBeenCalledTimes(1)
    wrapper.unmount()
  })

  it('does not create ObjectURL after image fetch aborts', async () => {
    const deferred = Promise.withResolvers<Blob>()
    vi.mocked(api.getAiChatMessageImage).mockImplementation(() => deferred.promise)
    const createObjectUrlSpy = vi
      .spyOn(URL, 'createObjectURL')
      .mockReturnValue('blob:should-not-exist')

    const wrapper = mount(AiChatMessageItem, {
      props: {
        message: {
          id: 10,
          conversationId: 1,
          role: 'user',
          content: 'with image',
          image: { mimeType: 'image/png' },
        },
      },
      global: { plugins: [i18n] },
    })

    wrapper.unmount()
    deferred.resolve(new Blob(['img'], { type: 'image/png' }))
    await flushPromises()

    expect(createObjectUrlSpy).not.toHaveBeenCalled()
  })

  it('clones attachment-image AST nodes instead of mutating in place', () => {
    const original = [['img', { src: 'attachment:image', alt: 'Chart' }]]
    const resolved = resolveAiChatAttachmentImageNodes(original, 'blob:chart')

    expect(resolved[0]?.[1]?.src).toBe('blob:chart')
    expect(original[0]?.[1]?.src).toBe('attachment:image')
  })

  it('emits sanitized error event and terminates stream on malformed or invalid SSE error frames', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const cases = [
      'event: error\ndata: <html>502 Bad Gateway</html>\n\n',
      'event: error\ndata: "plain-string"\n\n',
      'event: error\ndata: {"message":"   "}\n\n',
      'event: error\ndata: {}\n\n',
    ]
    for (const frame of cases) {
      vi.mocked(apiFetchRaw).mockResolvedValueOnce(sseResponse([frame]))
      const events: api.AiChatStreamEvent[] = []
      await api.streamAiChatMessage('tok', 1, 'hello', (event) => {
        events.push(event)
      })
      expect(events).toEqual([{ type: 'error', message: 'AI request failed' }])
    }
    expect(warnSpy).toHaveBeenCalledTimes(1)
  })

  it('hides retry button for non-persisted assistant message IDs even in error or interrupted state', () => {
    const failedLocal = mount(AiChatMessageItem, {
      props: {
        message: {
          id: 'streaming-assistant-123',
          role: 'assistant',
          content: 'Failed reply',
          status: 'error',
        },
        showMessageActions: true,
      },
      global: { plugins: [i18n] },
    })
    expect(failedLocal.find('button[aria-label="Retry"]').exists()).toBe(false)
    failedLocal.unmount()

    const interruptedLocal = mount(AiChatMessageItem, {
      props: {
        message: {
          id: 'streaming-assistant-456',
          role: 'assistant',
          content: 'Stopped reply',
          status: 'interrupted',
        },
        showMessageActions: true,
      },
      global: { plugins: [i18n] },
    })
    expect(interruptedLocal.find('button[aria-label="Retry"]').exists()).toBe(false)
    interruptedLocal.unmount()

    const persisted = mount(AiChatMessageItem, {
      props: {
        message: {
          id: 42,
          role: 'assistant',
          content: 'Persisted reply',
          status: 'error',
        },
        showMessageActions: true,
      },
      global: { plugins: [i18n] },
    })
    expect(persisted.find('button[aria-label="Retry"]').exists()).toBe(true)
    persisted.unmount()
  })
})
