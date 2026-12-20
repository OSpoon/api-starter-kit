import assert from 'node:assert/strict'
import test from 'node:test'

import { createJiti } from 'jiti'

const jiti = createJiti(import.meta.url)
const { getAiChatSpeechText } = await jiti.import('@api-starter-kit/ai-chat/speech-text')

test('keeps prose but omits fenced and inline code from speech', async () => {
  assert.equal(
    await getAiChatSpeechText('先检查配置。\n```ts\nconst ready = true\n```\n然后重试 `start()`。'),
    '先检查配置。\n\n然后重试。'
  )
})

test('extracts readable headings, link labels, image alt text, and quotes', async () => {
  assert.equal(
    await getAiChatSpeechText(
      '# 操作说明\n\n先**检查**配置。请打开[设置页面](https://example.com/settings)，查看![状态图](status.png)。\n\n> 检查完成后重启服务。'
    ),
    '操作说明\n\n先检查配置。请打开设置页面，查看状态图。\n\n检查完成后重启服务。'
  )
})

test('reads list and table content without Markdown markers or link URLs', async () => {
  assert.equal(
    await getAiChatSpeechText(
      '- [x] 第一项\n- [ ] 第二项\n\n| 名称 | 状态 |\n| --- | --- |\n| 服务 | [正常](https://example.com) |'
    ),
    '第一项\n\n第二项\n\n名称，状态\n服务，正常'
  )
})

test('keeps visible HTML text but omits markup and bare URL destinations', async () => {
  assert.equal(
    await getAiChatSpeechText(
      '打开 https://example.com/docs。<span>页面内容</span><script>secret()</script>'
    ),
    '打开。页面内容'
  )
})

test('omits raw math notation while preserving surrounding prose', async () => {
  assert.equal(
    await getAiChatSpeechText('公式推导如下：\n\n$$\n\\frac{a}{b}\n$$\n\n结果为 2。'),
    '公式推导如下：\n\n结果为 2。'
  )
})

test('returns no speech text for code-only replies', async () => {
  assert.equal(await getAiChatSpeechText('```ts\nconst ready = true\n```'), '')
})
