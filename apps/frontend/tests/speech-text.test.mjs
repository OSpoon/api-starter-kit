import assert from 'node:assert/strict'
import test from 'node:test'

import { getAiChatSpeechText } from '../src/features/ai/speech-text.ts'

test('keeps prose but omits fenced and inline code from speech', () => {
  assert.equal(
    getAiChatSpeechText('先检查配置。\n```ts\nconst ready = true\n```\n然后重试 `start()`。'),
    '先检查配置。\n\n然后重试。'
  )
})

test('returns no speech text for code-only replies', () => {
  assert.equal(getAiChatSpeechText('```ts\nconst ready = true\n```'), '')
})
