import {
  type CallToolResult,
  createMcpToolName,
  type LlmContent,
  type McpOutputSaver,
  toMcpModelContent,
} from '@earendil-works/pi-mcp'

import { redactAiAgentSensitiveValue } from '#ai/core/ai_agent_sensitive_data'

export type AiAgentMcpResultSummary = {
  contentTypes: string[]
  textCharacters: number
  structuredType?: 'array' | 'object' | 'string' | 'number' | 'boolean' | 'null'
  structuredCount?: number
}

export function summarizeAiAgentMcpResult(result: CallToolResult): AiAgentMcpResultSummary {
  const contentTypes = [...new Set(result.content.map(({ type }) => type))]
  const textCharacters = result.content.reduce(
    (total, block) => total + (block.type === 'text' ? block.text.length : 0),
    0
  )
  const structured = result.structuredContent
  if (structured === undefined) return { contentTypes, textCharacters }
  if (Array.isArray(structured)) {
    return {
      contentTypes,
      textCharacters,
      structuredType: 'array',
      structuredCount: structured.length,
    }
  }
  if (structured === null) return { contentTypes, textCharacters, structuredType: 'null' }
  if (typeof structured === 'object') {
    return {
      contentTypes,
      textCharacters,
      structuredType: 'object',
      structuredCount: Object.keys(structured).length,
    }
  }
  if (typeof structured === 'string') {
    return { contentTypes, textCharacters, structuredType: 'string' }
  }
  if (typeof structured === 'number') {
    return { contentTypes, textCharacters, structuredType: 'number' }
  }
  if (typeof structured === 'boolean') {
    return { contentTypes, textCharacters, structuredType: 'boolean' }
  }
  return { contentTypes, textCharacters }
}

function redactMcpContentBlock(
  block: CallToolResult['content'][number]
): CallToolResult['content'][number] {
  if (block.type === 'image' || block.type === 'audio') {
    const meta =
      '_meta' in block && block._meta !== undefined
        ? (redactAiAgentSensitiveValue(block._meta) as Record<string, unknown>)
        : undefined
    return {
      ...block,
      ...(meta !== undefined ? { _meta: meta } : {}),
    }
  }
  if (
    block.type === 'resource' &&
    block.resource &&
    typeof block.resource === 'object' &&
    'blob' in block.resource &&
    typeof block.resource.blob === 'string'
  ) {
    const resource = { ...block.resource }
    const blob = resource.blob
    delete (resource as { blob?: string }).blob
    const redactedResource = redactAiAgentSensitiveValue(resource) as Record<string, unknown>
    return {
      ...block,
      resource: {
        ...redactedResource,
        blob,
      } as typeof block.resource,
    }
  }
  return redactAiAgentSensitiveValue(block) as CallToolResult['content'][number]
}

export function redactMcpCallResult(result: CallToolResult): CallToolResult {
  const safeContent = Array.isArray(result.content)
    ? result.content.map(redactMcpContentBlock)
    : result.content
  const safeStructured =
    result.structuredContent !== undefined
      ? redactAiAgentSensitiveValue(result.structuredContent)
      : undefined
  const safeMeta =
    result._meta !== undefined
      ? (redactAiAgentSensitiveValue(result._meta) as Record<string, unknown>)
      : undefined
  return {
    ...result,
    content: safeContent,
    ...(safeStructured !== undefined ? { structuredContent: safeStructured } : {}),
    ...(safeMeta !== undefined ? { _meta: safeMeta } : {}),
  }
}

export async function toAiAgentMcpLlmContent(
  serverName: string,
  result: CallToolResult,
  saveOutput?: McpOutputSaver
): Promise<LlmContent[]> {
  const safeResult = redactMcpCallResult(result)
  const content = await toMcpModelContent(serverName, safeResult, {
    readResourceTool: createMcpToolName(serverName, 'resources_read'),
    saveOutput,
  })
  if (safeResult.structuredContent === undefined || safeResult.content.length === 0) return content
  return [
    ...content,
    { type: 'text', text: `Structured result:\n${JSON.stringify(safeResult.structuredContent)}` },
  ]
}
