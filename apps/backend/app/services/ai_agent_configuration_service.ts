import {
  type AiAgentToolMode,
  type BuiltInAiAgentToolName,
  builtInAiAgentToolNames,
} from '#ai/core/ai_agent_tool_catalog'
import AiAgentConfiguration from '#models/ai_agent_configuration'

export const aiAgentOpenApiHttpMethods = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const

export type AiAgentOpenApiHttpMethod = (typeof aiAgentOpenApiHttpMethods)[number]

export type AiAgentOpenApiToolSettings = {
  enabled: boolean
  methodModes: Record<AiAgentOpenApiHttpMethod, AiAgentOpenApiToolSettingsMode>
}

const openApiToolCode = 'openapi_operations'
type AiAgentOpenApiToolSettingsMode = AiAgentToolMode | 'disabled'

function defaultOpenApiMethodMode(
  method: AiAgentOpenApiHttpMethod
): AiAgentOpenApiToolSettingsMode {
  if (method === 'GET') return 'direct'
  if (method === 'DELETE') return 'disabled'
  return 'confirm'
}

function serializeOpenApiToolSettings(configuration: AiAgentConfiguration | null) {
  const modes = configuration?.toolModes ?? {}
  // Preserve existing system-data access while replacing the registered-query tool.
  return {
    enabled: Boolean(
      configuration?.enabledTools.includes(openApiToolCode) ||
      configuration?.enabledTools.includes('run_registered_query')
    ),
    methodModes: Object.fromEntries(
      aiAgentOpenApiHttpMethods.map((method) => [
        method,
        modes[`openapi:${method}`] ?? defaultOpenApiMethodMode(method),
      ])
    ) as AiAgentOpenApiToolSettings['methodModes'],
  }
}

export type AiAgentToolSetting = {
  code: BuiltInAiAgentToolName
  enabled: boolean
  mode: AiAgentToolMode
  modeConfigurable: boolean
  requiresConfirmation: boolean
}

type AiAgentToolSettingInput = Pick<AiAgentToolSetting, 'code' | 'enabled' | 'mode'>

export async function getAiAgentToolSettings(): Promise<AiAgentToolSetting[]> {
  const configuration = await AiAgentConfiguration.find(1)
  const configuredNames = new Set(configuration?.enabledTools ?? builtInAiAgentToolNames)
  const modes = configuration?.toolModes ?? {}
  return builtInAiAgentToolNames.map((code) => ({
    code,
    enabled: configuredNames.has(code),
    mode: modes[code] === 'confirm' ? 'confirm' : 'direct',
    modeConfigurable: true,
    requiresConfirmation: false,
  }))
}

export async function getEnabledAiAgentToolNames() {
  const settings = await getAiAgentToolSettings()
  return settings.filter((tool) => tool.enabled).map((tool) => tool.code)
}

export async function getAiAgentOpenApiToolSettings(): Promise<AiAgentOpenApiToolSettings> {
  return serializeOpenApiToolSettings(await AiAgentConfiguration.find(1))
}

export async function updateAiAgentToolSettings(
  settings: AiAgentToolSettingInput[],
  openApiSettings?: AiAgentOpenApiToolSettings
) {
  const allowedNames = new Set<string>(builtInAiAgentToolNames)
  const invalidNames = settings
    .filter((tool) => !allowedNames.has(tool.code))
    .map((tool) => tool.code)
  if (invalidNames.length) throw new Error(`未知的 Agent 工具：${invalidNames.join(', ')}`)
  const configured = new Map(settings.map((tool) => [tool.code, tool]))
  if (
    configured.size !== settings.length ||
    builtInAiAgentToolNames.some((name) => name !== 'read_pdf_attachment' && !configured.has(name))
  ) {
    throw new Error('必须为每个内置 Agent 工具提交且仅提交一项配置')
  }
  // Older clients omit the PDF setting. Preserve the administrator's saved value.
  const enabledTools = settings.filter((tool) => tool.enabled).map((tool) => tool.code)
  if (!configured.has('read_pdf_attachment')) {
    const currentEnabledTools = await getEnabledAiAgentToolNames()
    if (currentEnabledTools.includes('read_pdf_attachment'))
      enabledTools.push('read_pdf_attachment')
  }
  const toolModes = Object.fromEntries(
    builtInAiAgentToolNames.map((code) => [code, configured.get(code)?.mode ?? 'direct'])
  ) as Record<BuiltInAiAgentToolName, AiAgentToolMode>
  const current = await AiAgentConfiguration.find(1)
  const openApi = openApiSettings ?? serializeOpenApiToolSettings(current)
  const enabledToolsWithOpenApi = new Set<string>(enabledTools)
  if (openApi.enabled) enabledToolsWithOpenApi.add(openApiToolCode)
  else enabledToolsWithOpenApi.delete(openApiToolCode)
  const combinedToolModes: Record<string, AiAgentOpenApiToolSettingsMode> = {
    ...(current?.toolModes ?? {}),
    ...toolModes,
    ...Object.fromEntries(
      aiAgentOpenApiHttpMethods.map((method) => [`openapi:${method}`, openApi.methodModes[method]])
    ),
  }
  const configuration = await AiAgentConfiguration.updateOrCreate(
    { id: 1 },
    { enabledTools: [...enabledToolsWithOpenApi], toolModes: combinedToolModes }
  )
  return configuration
}
