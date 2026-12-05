import crypto from 'node:crypto'

import encryption from '@adonisjs/core/services/encryption'

import type { AiAgentActionImplementation } from '#ai/core/ai_agent_action_contracts'
import { defineAiAgentAction, getAiAgentActor, string } from '#ai/core/ai_agent_action_helpers'
import { builtInAiAgentToolNames } from '#ai/core/ai_agent_tool_catalog'
import type { AiAgentToolContext } from '#ai/core/ai_agent_tool_context'
import type { AiAgentKnowledgeSource } from '#ai/core/ai_agent_tool_context'
import { summarizeAiAgentToolParameters } from '#ai/core/ai_agent_tool_summary'
import {
  executeOpenApiAgentOperation,
  getOpenApiAgentOperation,
  isOpenApiAgentToolInConfirmMode,
  isOpenApiAgentToolName,
  summarizeOpenApiAgentArguments,
} from '#ai/registry/ai_agent_openapi_tool_registry'
import { getAiAgentToolSettings } from '#services/ai_agent_configuration_service'

const readableToolNames = builtInAiAgentToolNames

function object(input: Record<string, unknown>, key: string) {
  const value = input[key]
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(`${key} 无效`)
  return value as Record<string, unknown>
}

function documentIds(input: Record<string, unknown>) {
  const value = input.knowledgeCatalogDocumentIds
  if (value === undefined) return []
  if (!Array.isArray(value) || value.some((id) => !Number.isSafeInteger(id) || Number(id) <= 0)) {
    throw new Error('知识目录范围无效')
  }
  return value as number[]
}

async function assertConfirmationMode(toolName: string) {
  if (isOpenApiAgentToolName(toolName)) {
    if (!(await isOpenApiAgentToolInConfirmMode(toolName))) {
      throw new Error('Agent 工具已停用或执行策略已更改，请重新发起')
    }
    return
  }
  const settings = await getAiAgentToolSettings()
  const setting = settings.find((tool) => tool.code === toolName)
  if (!setting?.enabled || setting.mode !== 'confirm') {
    throw new Error('Agent 工具已停用或执行策略已更改，请重新发起')
  }
}

const callBuiltInToolAction: AiAgentActionImplementation = {
  permission: 'agent-config:read',
  async prepare(input) {
    const toolName = string(input, 'toolName', 128)
    const isOpenApiTool = isOpenApiAgentToolName(toolName)
    if (
      !isOpenApiTool &&
      !readableToolNames.includes(toolName as (typeof readableToolNames)[number])
    ) {
      throw new Error('该内置工具不支持确认后读取')
    }
    await assertConfirmationMode(toolName)
    const args = object(input, 'arguments')
    const ids = documentIds(input)
    const operation = isOpenApiTool ? await getOpenApiAgentOperation(toolName) : null
    if (isOpenApiTool && !operation) throw new Error('OpenAPI 操作不存在或已不可用')
    const parameterSummary = isOpenApiTool ? summarizeAiAgentToolParameters(args) : null
    const changeSummary = isOpenApiTool ? summarizeOpenApiAgentArguments(args) : null
    return {
      targetType: isOpenApiTool ? 'openapi_operation' : 'agent_tool',
      targetId: `${toolName}:${crypto.randomUUID()}`,
      targetSummary: {
        name: operation?.summary ?? toolName,
        ...(operation ? { method: operation.method, path: operation.path } : {}),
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
          JSON.stringify({ args, knowledgeCatalogDocumentIds: ids })
        ),
      },
    }
  },

  async execute({ confirmation, ctx, signal }) {
    const toolName = string(confirmation.payload, 'toolName', 128)
    await assertConfirmationMode(toolName)
    const encryptedArguments = string(confirmation.payload, 'encryptedArguments', 100_000)
    let args: Record<string, unknown>
    let knowledgeCatalogDocumentIds: number[]
    try {
      const decrypted = encryption.decrypt<string>(encryptedArguments)
      if (!decrypted) throw new Error()
      const parsed: unknown = JSON.parse(decrypted)
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error()
      const payload = parsed as Record<string, unknown>
      args = object(payload, 'args')
      knowledgeCatalogDocumentIds = documentIds(payload)
    } catch {
      throw new Error('Agent 工具参数已失效，请重新发起')
    }

    const actor = getAiAgentActor(ctx)
    const sources: AiAgentKnowledgeSource[] = []
    const toolContext: AiAgentToolContext = {
      userId: actor.id,
      conversationId: confirmation.conversationId,
      agentRunId: confirmation.agentRunId,
      auditContext: ctx,
      knowledgeCatalogDocumentIds: new Set(knowledgeCatalogDocumentIds),
      onKnowledgeSources: (items) => sources.push(...items),
    }
    if (isOpenApiAgentToolName(toolName)) {
      const operation = await getOpenApiAgentOperation(toolName)
      if (!operation) throw new Error('OpenAPI 操作不存在或已不可用')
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
