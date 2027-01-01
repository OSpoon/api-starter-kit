import type { AgentTool } from '#ai/agent'
import { proposeAiAgentAction } from '#ai/core/ai_agent_confirmation'
import {
  type BuiltInAiAgentToolName,
  builtInAiAgentToolNames,
} from '#ai/core/ai_agent_tool_catalog'
import type { AiAgentToolContext } from '#ai/core/ai_agent_tool_context'
import { createOpenApiAgentTools } from '#ai/registry/ai_agent_openapi_tool_registry'
import { createAiAgentToolSupport } from '#ai/registry/ai_agent_tool_helpers'
import { createReadPdfAttachmentTool } from '#ai/tools/read_pdf_attachment'
import { createRunAiWorkflowTool } from '#ai/tools/run_ai_workflow'
import { createSearchConversationHistoryTool } from '#ai/tools/search_conversation_history'
import { createSearchKnowledgeTool } from '#ai/tools/search_knowledge'
import { createSearchKnowledgeCatalogTool } from '#ai/tools/search_knowledge_catalog'
import { createAiAgentTaskPlanTool } from '#ai/tools/update_task_plan'
import { createNl2SqlWorkflowTools } from '#nl2sql/tools/workflow_tools'
import { getAiAgentToolSettings } from '#services/ai_agent_configuration_service'
import { listEnabledAiAgentMcpServers } from '#services/ai_agent_mcp_configuration_service'
import { createConfiguredMcpAgentTools } from '#services/ai_agent_mcp_service'
import { isSuperAdminUserId } from '#services/super_admin_access'

type WorkflowToolProvider = (context: AiAgentToolContext) => AgentTool[]

/**
 * Domain tools exposed only when running inside a visual workflow graph.
 * Register additional workflow-only capability providers here instead of
 * branching inside `createConfiguredAiAgentTools` or the workflow runner.
 */
const workflowToolProviders: WorkflowToolProvider[] = [createNl2SqlWorkflowTools]

function createWorkflowOnlyTools(context: AiAgentToolContext): AgentTool[] {
  return workflowToolProviders.flatMap((provider) => provider(context))
}

export function createAiAgentTools(input: AiAgentToolContext): AgentTool[] {
  const support = createAiAgentToolSupport(input)
  const knowledgeCatalogDocumentIds = input.knowledgeCatalogDocumentIds ?? new Set<number>()
  const knowledgeInput = { ...input, knowledgeCatalogDocumentIds }
  const factories = {
    search_knowledge_catalog: () => createSearchKnowledgeCatalogTool(knowledgeInput, support),
    search_knowledge: () => createSearchKnowledgeTool(knowledgeInput, support),
    read_pdf_attachment: () => createReadPdfAttachmentTool(input),
  } satisfies Record<BuiltInAiAgentToolName, () => AgentTool>
  const tools = builtInAiAgentToolNames
    .filter((name) =>
      input.capabilityMode === 'knowledge-only'
        ? name === 'search_knowledge_catalog' || name === 'search_knowledge'
        : name !== 'read_pdf_attachment' ||
          (input.hasPdfAttachments && input.capabilityMode !== 'channel')
    )
    .map((name) => factories[name]())

  if (!input.enabledToolNames) return tools
  const enabled = new Set<string>(input.enabledToolNames)
  return tools.filter((tool) => enabled.has(tool.name))
}

export async function createConfiguredAiAgentTools(
  input: AiAgentToolContext
): Promise<AgentTool[]> {
  if (input.enabledToolNames?.length === 0) return []

  const settings = await getAiAgentToolSettings()
  const settingByName = new Map<string, (typeof settings)[number]>(
    settings.map((setting) => [setting.code, setting] as const)
  )
  const enabledToolNames = input.enabledToolNames ? new Set<string>(input.enabledToolNames) : null
  const configuredInput = {
    ...input,
    enabledToolNames: settings
      .filter(
        (setting) => setting.enabled && (!enabledToolNames || enabledToolNames.has(setting.code))
      )
      .map((setting) => setting.code),
  }
  const tools = createAiAgentTools(configuredInput)
  if (input.capabilityMode === 'automation-readonly') {
    const readOnlyTools = new Set(['search_knowledge_catalog', 'search_knowledge'])
    return tools
      .filter((tool) => readOnlyTools.has(tool.name))
      .filter((tool) => settingByName.get(tool.name)?.mode !== 'confirm')
  }
  if (input.capabilityMode === 'knowledge-only') {
    return tools.map((tool) => configureToolConfirmation(tool, settingByName.get(tool.name), input))
  }

  const configuredTools = tools.map((tool) =>
    configureToolConfirmation(tool, settingByName.get(tool.name), configuredInput)
  )
  const openApiTools = await createOpenApiAgentTools(configuredInput)
  const support = createAiAgentToolSupport(configuredInput)
  const taskPlanTool = createAiAgentTaskPlanTool(configuredInput, support)
  const historyTool = createSearchConversationHistoryTool(configuredInput, support)
  const mcpTools =
    (input.capabilityMode === undefined || input.capabilityMode === 'full') &&
    (await isSuperAdminUserId(input.userId))
      ? await createConfiguredMcpAgentTools(await listEnabledAiAgentMcpServers(), configuredInput)
      : []
  const workflowTool = createRunAiWorkflowTool(configuredInput)
  return [
    ...configuredTools,
    ...openApiTools,
    taskPlanTool,
    historyTool,
    workflowTool,
    ...(input.workflowRun ? createWorkflowOnlyTools(configuredInput) : []),
    ...mcpTools,
  ]
}

function configureToolConfirmation(
  tool: AgentTool,
  setting: Awaited<ReturnType<typeof getAiAgentToolSettings>>[number] | undefined,
  context: AiAgentToolContext
) {
  const configurableTool = tool as AgentTool & {
    prepareConfirmation?: (args: unknown) => Promise<unknown>
  }
  if (setting?.mode === 'confirm' && setting.enabled) {
    if (!configurableTool.prepareConfirmation) {
      configurableTool.prepareConfirmation = async (args) => {
        if (!args || typeof args !== 'object' || Array.isArray(args)) {
          throw new Error('工具参数必须是对象')
        }
        return proposeAiAgentAction({
          action: 'call_builtin_tool',
          actionInput: {
            toolName: tool.name,
            arguments: args as Record<string, unknown>,
            knowledgeCatalogDocumentIds: [...(context.knowledgeCatalogDocumentIds ?? [])],
          },
          conversationId: context.conversationId,
          userId: context.userId,
          agentRunId: context.agentRunId,
        })
      }
    }
  } else {
    delete configurableTool.prepareConfirmation
  }
  tool.description = `${tool.description}\nExecution policy: ${setting?.mode === 'confirm' ? 'require user confirmation before running' : 'execute directly'}.`
  return tool
}
