import '@adonisjs/core/providers/vinejs_provider'

import vine from '@vinejs/vine'

import { parsePinnedAiAgentPiExtensionSource } from '#ai/agent/pi/package_source'
import { builtInAiAgentToolNames } from '#ai/core/ai_agent_tool_catalog'

const validPiExtensionPackageSource = vine.createRule((value: unknown, _options, field) => {
  if (typeof value !== 'string') return
  try {
    parsePinnedAiAgentPiExtensionSource(value)
  } catch (error) {
    field.report(error instanceof Error ? error.message : 'Pi 扩展包源无效', 'invalidSource', field)
  }
})

export const updateAiAgentConfigurationValidator = vine.compile(
  vine.object({
    tools: vine
      .array(
        vine.object({
          code: vine.enum(builtInAiAgentToolNames),
          enabled: vine.boolean(),
          mode: vine.enum(['direct', 'confirm'] as const),
        })
      )
      .minLength(builtInAiAgentToolNames.length - 1)
      .maxLength(builtInAiAgentToolNames.length),
    openapi: vine
      .object({
        enabled: vine.boolean(),
        methodModes: vine.object({
          GET: vine.enum(['disabled', 'direct', 'confirm'] as const),
          POST: vine.enum(['disabled', 'direct', 'confirm'] as const),
          PUT: vine.enum(['disabled', 'direct', 'confirm'] as const),
          PATCH: vine.enum(['disabled', 'direct', 'confirm'] as const),
          DELETE: vine.enum(['disabled', 'direct', 'confirm'] as const),
        }),
      })
      .optional(),
  })
)

const validMcpHttpUrl = vine.createRule((value: unknown, _options, field) => {
  if (typeof value !== 'string') return
  try {
    const url = new URL(value)
    const authority = url.href.slice(url.protocol.length + 2).split(/[/?#]/, 1)[0] ?? ''
    if (
      !['http:', 'https:'].includes(url.protocol) ||
      !url.hostname ||
      url.username ||
      url.password ||
      url.hash ||
      value.includes('#') ||
      authority.includes('@')
    ) {
      field.report('MCP HTTP URL 无效', 'invalidMcpHttpUrl', field)
    }
  } catch {
    field.report('MCP HTTP URL 无效', 'invalidMcpHttpUrl', field)
  }
})

const validMcpHeaders = vine.createRule((value: unknown, _options, field) => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return
  const headers = Object.entries(value)
  const seen = new Set<string>()
  if (
    headers.some(([name]) => {
      const normalizedName = name.toLowerCase()
      if (!/^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/.test(name) || seen.has(normalizedName)) return true
      seen.add(normalizedName)
      return false
    })
  ) {
    field.report('MCP 请求头配置无效', 'invalidMcpHeaders', field)
  }
})

const mcpHeaders = vine.record(vine.string().regex(/^[^\0\r\n]*$/)).use(validMcpHeaders())

const mcpMessageBytes = () => vine.number().withoutDecimals().min(1).optional()
const mcpCommonConfiguration = {
  description: vine.string().optional(),
  enabled: vine.boolean().optional(),
  timeout: vine.number().min(0.001).optional(),
}
const mcpReconnectConfiguration = vine.object({
  initialDelayMs: vine.number().withoutDecimals().min(0).optional(),
  maxDelayMs: vine.number().withoutDecimals().min(0).optional(),
  maxRetries: vine.number().withoutDecimals().min(0).optional(),
})

const stdioMcpServerConfiguration = vine.object({
  id: vine.string().uuid().optional(),
  type: vine.enum(['stdio'] as const).optional(),
  ...mcpCommonConfiguration,
  command: vine
    .string()
    .trim()
    .minLength(1)
    .regex(/^(?:\/.+|[A-Za-z0-9][A-Za-z0-9._+-]*)$/),
  args: vine.array(vine.string().regex(/^[^\0]*$/)).optional(),
  cwd: vine
    .string()
    .trim()
    .regex(/^\/.*$/)
    .optional()
    .nullable(),
  env: vine
    .record(vine.string().regex(/^[^\0]*$/))
    .validateKeys((keys, field) => {
      if (!keys.every((key) => /^[A-Za-z_][A-Za-z0-9_]*$/.test(key))) {
        field.report('MCP 环境变量名称无效', 'invalidEnvironmentKeys', field)
      }
    })
    .optional(),
  removeEnvironmentKeys: vine.array(vine.string().regex(/^[A-Za-z_][A-Za-z0-9_]*$/)).optional(),
  removeHeaderNames: vine.array(vine.string().regex(/^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/)).optional(),
  inheritEnv: vine.boolean().optional(),
  stderr: vine.enum(['pipe', 'inherit'] as const).optional(),
  maxMessageBytes: mcpMessageBytes(),
  maxStderrBytes: vine.number().withoutDecimals().min(1).optional(),
  closeTimeoutMs: vine.number().withoutDecimals().min(0).optional(),
})

const httpMcpServerConfiguration = vine.object({
  id: vine.string().uuid().optional(),
  type: vine.enum(['http', 'streamable-http'] as const).optional(),
  ...mcpCommonConfiguration,
  url: vine
    .string()
    .trim()
    .minLength(1)
    .url({ protocols: ['http', 'https'], require_protocol: true, require_tld: false })
    .use(validMcpHttpUrl()),
  headers: mcpHeaders.optional(),
  removeEnvironmentKeys: vine.array(vine.string().regex(/^[A-Za-z_][A-Za-z0-9_]*$/)).optional(),
  removeHeaderNames: vine.array(vine.string().regex(/^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/)).optional(),
  openGetStream: vine.boolean().optional(),
  maxMessageBytes: mcpMessageBytes(),
  reconnect: mcpReconnectConfiguration.optional(),
})

const mcpServerConfiguration = vine.union([
  vine.union.if(
    (value) =>
      value.type === 'http' || value.type === 'streamable-http' || typeof value.url === 'string',
    httpMcpServerConfiguration
  ),
  vine.union.else(stdioMcpServerConfiguration),
])

export const updateAiAgentMcpConfigurationValidator = vine.compile(
  vine.object({
    mcpServers: vine.record(mcpServerConfiguration).validateKeys((keys, field) => {
      if (!keys.every((key) => key.trim().length > 0 && !/[\\/\0]/.test(key))) {
        field.report('MCP 服务名称无效', 'invalidServerNames', field)
      }
    }),
  })
)

export const updateAiAgentMcpServerValidator = vine.compile(
  vine.object({ enabled: vine.boolean() })
)

export const updateAiAgentMcpToolExecutionModeValidator = vine.compile(
  vine.object({
    toolName: vine
      .string()
      .trim()
      .minLength(1)
      .maxLength(256)
      .regex(/^[^\0]+$/),
    mode: vine.enum(['direct', 'confirm'] as const),
  })
)

export const aiAgentMcpServerIdValidator = vine.compile(
  vine.object({
    id: vine
      .string()
      .trim()
      .minLength(1)
      .maxLength(64)
      .regex(/^[^/\\\0]+$/),
  })
)

export const updateMineruTokenValidator = vine.compile(
  vine.object({
    token: vine
      .string()
      .trim()
      .minLength(1)
      .maxLength(1024)
      .regex(/^[!-~]+$/)
      .nullable()
      .optional(),
    enable: vine.boolean().optional(),
  })
)

export const installAiAgentSkillsValidator = vine.compile(
  vine.object({
    source: vine
      .string()
      .trim()
      .minLength(1)
      .regex(
        /^(?:[A-Za-z0-9_-][A-Za-z0-9_.-]*\/[A-Za-z0-9_-][A-Za-z0-9_.-]*(?:@[A-Za-z0-9._/-]+)?|git@[A-Za-z0-9.-]+:[^\s]+\.git|https:\/\/\S+|ssh:\/\/(?:git@)?\S+\.git)$/i
      ),
  })
)

export const aiAgentPiExtensionPackageSourceValidator = vine.compile(
  vine.object({ source: vine.string().trim().minLength(1).use(validPiExtensionPackageSource()) })
)

export const installAiAgentSkillZipValidator = vine.compile(
  vine.object({ file: vine.file({ extnames: ['zip'] }) })
)

export const updateAiAgentSkillValidator = vine.compile(vine.object({ enabled: vine.boolean() }))

export const aiAgentSkillCodeValidator = vine.compile(
  vine.object({
    code: vine
      .string()
      .trim()
      .minLength(1)
      .regex(/^(?!\.{1,2}$)[^/\\\0]+$/),
  })
)
