import crypto from 'node:crypto'

import encryption from '@adonisjs/core/services/encryption'
import type { CallToolResult } from '@earendil-works/pi-mcp'

import { attachAiAgentMcpResultImage } from '#ai/agent/mcp/mcp_image_content'
import type { AiAgentActionImplementation } from '#ai/core/ai_agent_action_contracts'
import {
  decryptActionArguments,
  defineAiAgentAction,
  getAiAgentActor,
  record,
  string,
} from '#ai/core/ai_agent_action_helpers'
import { redactAiAgentSensitiveValue } from '#ai/core/ai_agent_sensitive_data'
import { sanitizeAiAgentToolErrorMessage } from '#ai/core/ai_agent_tool_errors'
import { summarizeAiAgentToolParameters } from '#ai/core/ai_agent_tool_summary'
import {
  type AiAgentMcpServer,
  getAiAgentMcpServer,
} from '#services/ai_agent_mcp_configuration_service'
import {
  callConfiguredAiAgentMcpTool,
  discoverAiAgentMcpServerTools,
  summarizeAiAgentMcpResult,
  validateAiAgentMcpArguments,
} from '#services/ai_agent_mcp_service'
import { attachAiChatMessageImage } from '#services/ai_chat_image_service'
import { isSuperAdmin } from '#services/super_admin_access'

export function getAiAgentMcpResultText(result: CallToolResult) {
  return JSON.stringify(
    redactAiAgentSensitiveValue({
      content: result.content,
      structuredContent: result.structuredContent,
      isError: result.isError,
    })
  )
}

async function findTool(server: AiAgentMcpServer, name: string) {
  const tools = await discoverAiAgentMcpServerTools(server)
  const tool = tools.find((candidate) => candidate.name === name)
  if (!tool) throw new Error('MCP 服务未提供此工具')
  return tool
}

const callMcpToolAction: AiAgentActionImplementation = {
  permission: 'agent-config:update',
  async prepare(input) {
    const serverId = string(input, 'serverId', 64)
    const server = await getAiAgentMcpServer(serverId)
    const toolName = string(input, 'toolName')
    if (!server.enabled) throw new Error('MCP 服务已停用')
    const args = validateAiAgentMcpArguments(
      await findTool(server, toolName),
      record(input, 'arguments')
    )
    const parameterSummary = summarizeAiAgentToolParameters(args)
    return {
      targetType: 'mcp_server_tool',
      targetId: `mcp-confirmation:${crypto.randomUUID()}`,
      targetSummary: { name: server.name, toolName },
      payload: {
        serverId: server.id,
        toolName,
        parameterSummary,
        encryptedArguments: encryption.encrypt(JSON.stringify(args)),
      },
    }
  },
  async execute({ confirmation, ctx, signal }) {
    const actor = getAiAgentActor(ctx)
    if (!(await isSuperAdmin(actor))) {
      throw new Error('仅超级管理员可执行 MCP 工具')
    }
    const encryptedArguments = string(confirmation.payload, 'encryptedArguments')
    const args = decryptActionArguments(encryptedArguments, 'MCP 工具参数已失效，请重新发起')
    const { result: rawResult, server } = await callConfiguredAiAgentMcpTool({
      serverId: string(confirmation.payload, 'serverId', 64),
      toolName: string(confirmation.payload, 'toolName'),
      args,
      userId: actor.id,
      auditContext: ctx,
      signal,
    })
    const result = await attachAiAgentMcpResultImage(
      server,
      rawResult,
      async ({ data }) => {
        if (!confirmation.assistantMessageId) return false
        return attachAiChatMessageImage(
          {
            messageId: confirmation.assistantMessageId,
            conversationId: confirmation.conversationId,
            userId: actor.id,
          },
          data
        )
      },
      signal
    )
    if (result.isError) {
      throw new Error(
        sanitizeAiAgentToolErrorMessage(getAiAgentMcpResultText(result)) ?? 'MCP 工具执行失败'
      )
    }
    return {
      mcpToolName: string(confirmation.payload, 'toolName'),
      mcpToolResult: getAiAgentMcpResultText(result),
      mcpToolResultSummary: summarizeAiAgentMcpResult(result),
    }
  },
}

export const aiAgentMcpActions = {
  call_mcp_tool: defineAiAgentAction(callMcpToolAction, {
    impact: 'standard',
    summarize: (payload) => [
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
