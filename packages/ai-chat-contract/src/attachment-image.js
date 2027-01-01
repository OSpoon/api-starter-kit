import { parseMarkdown } from 'comark/parse'
import { renderMarkdown } from 'comark/render'

const skippedTags = new Set(['code', 'pre'])

function hasAttachmentImageInNodes(nodes) {
  for (const node of nodes) {
    if (!Array.isArray(node)) continue
    const [tag, attrs, ...children] = node
    if (skippedTags.has(tag)) continue
    if (tag === 'img' && attrs?.src === 'attachment:image') return true
    if (children.length && hasAttachmentImageInNodes(children)) return true
  }
  return false
}

export async function hasAiChatAttachmentImage(content) {
  const { nodes } = await parseMarkdown(content)
  return hasAttachmentImageInNodes(nodes)
}

export function resolveAiChatAttachmentImageNodes(nodes, imageSource) {
  const result = []
  for (const node of nodes) {
    if (!Array.isArray(node)) {
      result.push(node)
      continue
    }
    const [tag, attrs] = node
    if (tag === 'img' && attrs?.src === 'attachment:image') {
      if (imageSource) {
        attrs.src = imageSource
        result.push(node)
      }
      continue
    }
    if (!skippedTags.has(tag) && node.length > 2) {
      const next = resolveAiChatAttachmentImageNodes(node.slice(2), imageSource)
      node.splice(2, node.length - 2, ...next)
    }
    result.push(node)
  }
  return result
}

export async function resolveAiChatImageMarkdown(content, imageSource) {
  const doc = await parseMarkdown(content)
  if (!hasAttachmentImageInNodes(doc.nodes)) return content
  doc.nodes = resolveAiChatAttachmentImageNodes(doc.nodes, imageSource)
  return (await renderMarkdown(doc)).trim()
}
