import crypto from 'node:crypto'

import encryption from '@adonisjs/core/services/encryption'

import type { AiAgentActionImplementation } from '#ai/core/ai_agent_action_contracts'
import {
  decryptActionArguments,
  defineAiAgentAction,
  getAiAgentActor,
  integerArray,
  record as object,
  string,
} from '#ai/core/ai_agent_action_helpers'
import { ensureAiAgentPermission } from '#ai/core/ai_agent_authorization'
import { builtInAiAgentToolNames } from '#ai/core/ai_agent_tool_catalog'
import type {
  AiAgentCapabilityMode,
  AiAgentKnowledgeSource,
  AiAgentToolContext,
} from '#ai/core/ai_agent_tool_context'
import { summarizeAiAgentToolParameters } from '#ai/core/ai_agent_tool_summary'
import {
  executeOpenApiAgentOperation,
  getOpenApiAgentOperation,
  isOpenApiAgentToolInConfirmMode,
  isOpenApiAgentToolName,
  summarizeOpenApiAgentArguments,
  validateOpenApiAgentInput,
} from '#ai/registry/ai_agent_openapi_tool_registry'
import { assertAiAgentToolMode } from '#ai/registry/ai_agent_tool_helpers'

const readableToolNames = builtInAiAgentToolNames
const knowledgeToolNames = new Set(['search_knowledge_catalog', 'search_knowledge'])
const validCapabilityModes = new Set<AiAgentCapabilityMode>([
  'full',
  'channel',
  'knowledge-only',
  'automation-readonly',
])

function documentIds(input: Record<string, unknown>) {
  return integerArray(input, 'knowledgeCatalogDocumentIds', {
    optional: true,
    errorMessage: '知识目录范围无效',
  })
}

function parseCapabilityMode(input: Record<string, unknown>): AiAgentCapabilityMode {
  const value = input.capabilityMode
  if (value === undefined) return 'full'
  if (typeof value !== 'string' || !validCapabilityModes.has(value as AiAgentCapabilityMode)) {
    throw new Error('capabilityMode 无效')
  }
  return value as AiAgentCapabilityMode
}

function parseHasPdfAttachments(input: Record<string, unknown>): boolean {
  const value = input.hasPdfAttachments
  if (value === undefined) return false
  if (typeof value !== 'boolean') throw new Error('hasPdfAttachments 无效')
  return value
}

async function assertConfirmationMode(toolName: string) {
  if (isOpenApiAgentToolName(toolName)) {
    if (!(await isOpenApiAgentToolInConfirmMode(toolName))) {
      throw new Error('Agent 工具已停用或执行策略已更改，请重新发起')
    }
    return
  }
  await assertAiAgentToolMode(toolName, 'confirm')
}

async function assertToolPermission(toolName: string, userId: number) {
  if (knowledgeToolNames.has(toolName)) {
    await ensureAiAgentPermission(userId, 'knowledge:read')
  }
}

const callBuiltInToolAction: AiAgentActionImplementation = {
  // Keep a restrictive default for generic callers that do not inspect payload.toolName;
  // confirmation flow checks the underlying tool capability (knowledge:read, PDF ownership, or target API Bearer RBAC).
  permission: 'agent-config:read',
  async prepare(input, actorUserId) {
    const toolName = string(input, 'toolName', 128)
    const isOpenApiTool = isOpenApiAgentToolName(toolName)
    if (
      !isOpenApiTool &&
      !readableToolNames.includes(toolName as (typeof readableToolNames)[number])
    ) {
      throw new Error('该内置工具不支持确认后读取')
    }
    await assertToolPermission(toolName, actorUserId)
    await assertConfirmationMode(toolName)
    const rawArgs = object(input, 'arguments')
    const ids = documentIds(input)
    const capabilityMode = parseCapabilityMode(input)
    const hasPdfAttachments = parseHasPdfAttachments(input)
    if (isOpenApiTool && capabilityMode !== 'full') {
      throw new Error('当前会话模式不支持调用 OpenAPI 工具')
    }
    if (toolName === 'read_pdf_attachment' && (!hasPdfAttachments || capabilityMode !== 'full')) {
      throw new Error('当前会话没有可读取的 PDF 附件')
    }
    const operation = isOpenApiTool ? await getOpenApiAgentOperation(toolName) : null
    if (isOpenApiTool && !operation) throw new Error('OpenAPI 操作不存在或已不可用')
    const args = operation ? validateOpenApiAgentInput(operation, rawArgs) : rawArgs
    const parameterSummary = isOpenApiTool ? summarizeAiAgentToolParameters(args) : null
    const changeSummary = isOpenApiTool ? summarizeOpenApiAgentArguments(args) : null
    return {
      targetType: isOpenApiTool ? 'openapi_operation' : 'agent_tool',
      targetId: `${toolName}:${crypto.randomUUID()}`,
      targetSummary: {
        name: operation?.summary ?? toolName,
        ...(operation
          ? { method: operation.method, path: operation.path, aiRisk: operation.aiRisk }
          : {}),
      },
      payload: {
        toolName,
        ...(operation
          ? {
              apiOperation: `${operation.method} ${operation.path}`,
              parameterSummary,
              changeSummary,
            }
          : { parameterNames: Object.keys(args) }),
        encryptedArguments: encryption.encrypt(
          JSON.stringify({
            args,
            knowledgeCatalogDocumentIds: ids,
            capabilityMode,
            ...(hasPdfAttachments ? { hasPdfAttachments: true } : {}),
          })
        ),
      },
    }
  },

  async execute({ confirmation, ctx, signal }) {
    const toolName = string(confirmation.payload, 'toolName', 128)
    const actor = getAiAgentActor(ctx)
    await assertToolPermission(toolName, actor.id)
    await assertConfirmationMode(toolName)
    const encryptedArguments = string(confirmation.payload, 'encryptedArguments', 100_000)
    const payload = decryptActionArguments(encryptedArguments, 'Agent 工具参数已失效，请重新发起')
    let args: Record<string, unknown>
    let knowledgeCatalogDocumentIds: number[]
    let capabilityMode: AiAgentCapabilityMode
    let hasPdfAttachments: boolean
    try {
      args = object(payload, 'args')
      knowledgeCatalogDocumentIds = documentIds(payload)
      capabilityMode = parseCapabilityMode(payload)
      hasPdfAttachments = parseHasPdfAttachments(payload)
    } catch {
      throw new Error('Agent 工具参数已失效，请重新发起')
    }

    const sources: AiAgentKnowledgeSource[] = []
    const toolContext: AiAgentToolContext = {
      userId: actor.id,
      conversationId: confirmation.conversationId,
      agentRunId: confirmation.agentRunId,
      auditContext: ctx,
      knowledgeCatalogDocumentIds: new Set(knowledgeCatalogDocumentIds),
      capabilityMode,
      ...(hasPdfAttachments ? { hasPdfAttachments: true } : {}),
      onKnowledgeSources: (items) => sources.push(...items),
    }
    if (isOpenApiAgentToolName(toolName)) {
      if (capabilityMode !== 'full') {
        throw new Error('当前会话模式不支持调用 OpenAPI 工具')
      }
      const operation = await getOpenApiAgentOperation(toolName)
      if (!operation) throw new Error('OpenAPI 操作不存在或已不可用')
      if (
        confirmation.payload.apiOperation !== `${operation.method} ${operation.path}` ||
        (confirmation.targetSummary?.aiRisk !== 'sensitive' && operation.aiRisk === 'sensitive')
      ) {
        throw new Error('接口已变更，请重新发起操作')
      }
      const result = await executeOpenApiAgentOperation({
        operation,
        args,
        ctx,
        userId: actor.id,
        signal,
        allowCredentialReturn: true,
      })
      const credential = 'credential' in result ? result.credential : undefined
      const safeResult: Record<string, unknown> = { ...result }
      delete safeResult.credential
      return {
        agentToolName: toolName,
        agentToolResult: JSON.stringify(safeResult),
        ...(credential ? { credential } : {}),
      }
    }
    if (toolName === 'read_pdf_attachment' && (!hasPdfAttachments || capabilityMode !== 'full')) {
      throw new Error('当前会话没有可读取的 PDF 附件')
    }
    const { createAiAgentTools } = await import('#ai/registry/ai_agent_tool_registry')
    const tool = createAiAgentTools(toolContext).find((candidate) => candidate.name === toolName)
    if (!tool) throw new Error('Agent 工具不可用，请重新发起')
    const result = await tool.execute(`confirmation:${confirmation.id}`, args, signal)
    const details = result.details as { kind?: unknown; message?: unknown } | undefined
    if (details?.kind === 'action_error' || details?.kind === 'query_error') {
      throw new Error(typeof details.message === 'string' ? details.message : 'Agent 工具读取失败')
    }
    const text = result.content
      .filter((item) => item.type === 'text')
      .map((item) => item.text)
      .join('\n')
    return {
      agentToolName: toolName,
      agentToolResult: text,
      ...(sources.length ? { agentToolSources: sources } : {}),
    }
  },
}

export const aiAgentBuiltInToolActions = {
  call_builtin_tool: defineAiAgentAction(callBuiltInToolAction, {
    impact: 'standard',
    summarize: (payload) => [
      ...(typeof payload.apiOperation === 'string'
        ? [{ field: 'api_operation', value: payload.apiOperation }]
        : []),
      ...(Array.isArray(payload.changeSummary)
        ? payload.changeSummary.filter(
            (item): item is { field: string; value: string } =>
              item !== null &&
              typeof item === 'object' &&
              typeof item.field === 'string' &&
              typeof item.value === 'string'
          )
        : []),
      {
        field: 'tool_name',
        value: typeof payload.toolName === 'string' ? payload.toolName : 'unknown',
      },
      {
        field: 'parameter_names',
        value: Array.isArray(payload.parameterSummary)
          ? payload.parameterSummary
              .filter(
                (item): item is { name: string; type: string } =>
                  item !== null &&
                  typeof item === 'object' &&
                  typeof item.name === 'string' &&
                  typeof item.type === 'string'
              )
              .map(({ name, type }) => `${name} (${type})`)
              .join(', ') || '无参数'
          : Array.isArray(payload.parameterNames)
            ? payload.parameterNames.join(', ')
            : 'not_set',
      },
    ],
  }),
}
