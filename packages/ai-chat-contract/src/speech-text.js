import { parseMarkdown } from 'comark/parse'

const skippedTags = new Set(['code', 'pre', 'script', 'style'])
const blockTags = new Set([
  'blockquote',
  'dd',
  'div',
  'dl',
  'dt',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'li',
  'ol',
  'p',
  'section',
  'ul',
])

function getNodeText(node) {
  if (typeof node === 'string') return node

  const [tag, attributes, ...children] = node
  if (!tag || skippedTags.has(tag)) return ''
  if (tag === 'img') return typeof attributes.alt === 'string' ? attributes.alt : ''

  const childText = children.map(getNodeText).join('')
  if (tag === 'a' && typeof attributes.href === 'string' && childText.trim() === attributes.href)
    return ''
  if (tag === 'tr')
    return `${children
      .map(getNodeText)
      .map((text) => text.trim())
      .filter(Boolean)
      .join('，')}\n`
  if (blockTags.has(tag)) return `\n${childText}\n`
  return childText
}

export async function getAiChatSpeechText(content) {
  // shortcut: common equation delimiters are skipped; use a math-aware parser for narration.
  const speechMarkdown = content
    .replace(/\[\[action:([A-Za-z0-9_-]+)\]\]/g, '')
    .replace(/\\\[[\s\S]*?\\\]/g, ' ')
    .replace(/\\\([\s\S]*?\\\)/g, ' ')
    .replace(/(?<!\\)\$\$[\s\S]*?(?<!\\)\$\$/g, ' ')
    .replace(/(?<!\\)\$(?!\$)[^\n$]+(?<!\\)\$(?!\$)/g, ' ')
  const { nodes } = await parseMarkdown(speechMarkdown)
  return nodes
    .map(getNodeText)
    .join('')
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]*\n[ \t]*/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/[ \t]+([，。！？；：,.!?;:])/g, '$1')
    .trim()
}
