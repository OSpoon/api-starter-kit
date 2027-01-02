import type { HttpContext } from '@adonisjs/core/http'
import logger from '@adonisjs/core/services/logger'
import { requiresManualApproval } from '@api-starter-kit/ai-chat-contract/approval'
import openapi from '@foadonis/openapi/services/main'
import { z } from 'zod'

import type { AgentTool } from '#ai/agent'
import { AiAgentPermissionDeniedError } from '#ai/core/ai_agent_authorization'
import { proposeAiAgentAction } from '#ai/core/ai_agent_confirmation'
import { redactAiAgentSensitiveValue } from '#ai/core/ai_agent_sensitive_data'
import type { AiAgentToolContext } from '#ai/core/ai_agent_tool_context'
import { createAiAgentTool } from '#ai/registry/ai_agent_tool_helpers'
import { appUrl } from '#config/app'
import { getAiAgentOpenApiToolSettings } from '#services/ai_agent_configuration_service'
import { recordAuditEvent } from '#services/audit_log'

const methods = ['get', 'post', 'put', 'patch', 'delete'] as const
type OpenApiMethod = (typeof methods)[number]
type OpenApiOperation = {
  name: string
  method: Uppercase<OpenApiMethod>
  path: string
  aiRisk: 'standard' | 'sensitive'
  operationId: string
  summary: string
  description: string
  parameters: OpenApiParameter[]
  requestBody?: Record<string, unknown>
}
type OpenApiParameter = {
  name: string
  in: 'path' | 'query'
  required: boolean
  style: 'simple' | 'form'
  explode: boolean
  description?: string
  schema: Record<string, unknown>
}

type OpenApiDocument = Awaited<ReturnType<typeof openapi.buildDocument>>
type OpenApiRecord = Record<string, unknown>

const responseLimitBytes = 96 * 1024
const maxReadBytes = 2 * 1024 * 1024
const timeoutMs = 30_000
const excludedPaths = [
  '/api/v1/system/logs/',
  '/api/v1/auth/',
  '/api/v1/integrations/',
  '/api/v1/embed/',
  '/api/v1/ai-chat/',
  '/api/v1/system/agent-config',
  '/api/v1/account/password',
  '/api/v1/account/logout',
  '/api/v1/account/2fa',
  '/api/v1/account/github',
  '/api/v1/account/channel-identities',
  '/api/v1/media/',
]

function record(value: unknown): OpenApiRecord | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as OpenApiRecord)
    : null
}

function resolvePointer(document: OpenApiDocument, reference: string) {
  if (!reference.startsWith('#/')) return undefined
  let value: unknown = document
  for (const part of reference.slice(2).split('/')) {
    const key = part.replaceAll('~1', '/').replaceAll('~0', '~')
    value = record(value)?.[key]
    if (value === undefined) return undefined
  }
  return value
}

function resolveObject(document: OpenApiDocument, value: unknown): OpenApiRecord | null {
  const source = record(value)
  if (!source) return null
  if (typeof source.$ref !== 'string') return source
  const referenced = record(resolvePointer(document, source.$ref))
  return referenced ? { ...referenced, ...source, $ref: undefined } : null
}

function resolveSchema(
  document: OpenApiDocument,
  value: unknown,
  references = new Set<string>()
): OpenApiRecord {
  const source = record(value)
  if (!source) return {}
  let schema: OpenApiRecord = { ...source }
  if (typeof source.$ref === 'string') {
    if (references.has(source.$ref)) return { type: 'object', additionalProperties: true }
    const referenced = record(resolvePointer(document, source.$ref))
    if (!referenced) return {}
    const nextReferences = new Set(references).add(source.$ref)
    schema = { ...resolveSchema(document, referenced, nextReferences), ...source }
    delete schema.$ref
  }
  delete schema.example
  delete schema.examples
  if (record(schema.properties)) {
    schema.properties = Object.fromEntries(
      Object.entries(record(schema.properties)!).flatMap(([name, property]) => {
        if (record(property)?.readOnly === true) return []
        return [[name, resolveSchema(document, property, references)]]
      })
    )
  }
  if (schema.items) schema.items = resolveSchema(document, schema.items, references)
  for (const key of ['allOf', 'oneOf', 'anyOf']) {
    if (Array.isArray(schema[key])) {
      schema[key] = (schema[key] as unknown[]).map((item) =>
        resolveSchema(document, item, references)
      )
    }
  }
  return schema
}

function isBearerSecured(document: OpenApiDocument, operation: OpenApiRecord) {
  const security = Array.isArray(operation.security)
    ? operation.security
    : (record(document)?.security as unknown[] | undefined)
  return Boolean(
    security?.some((requirement) => {
      const entry = record(requirement)
      return Array.isArray(entry?.bearerAuth)
    })
  )
}

function supportsJsonResponse(document: OpenApiDocument, operation: OpenApiRecord) {
  const responses = record(operation.responses)
  if (!responses) return false
  return Object.entries(responses).some(([status, response]) => {
    if (!/^2\d\d$/.test(status)) return false
    const content = record(resolveObject(document, response)?.content)
    return status === '204' || Boolean(content && Object.keys(content).some(isJsonMediaType))
  })
}

function isJsonMediaType(mediaType: string) {
  return mediaType === 'application/json' || /^application\/[a-z0-9.+-]+\+json$/i.test(mediaType)
}

function getJsonRequestBody(document: OpenApiDocument, operation: OpenApiRecord) {
  if (!operation.requestBody) return undefined
  const requestBody = resolveObject(document, operation.requestBody)
  const content = record(requestBody?.content)
  if (!content) return null
  const mediaType = Object.keys(content).find(isJsonMediaType)
  if (!mediaType) return null
  const media = record(content[mediaType])
  return {
    required: requestBody?.required === true,
    schema: resolveSchema(document, media?.schema),
  }
}

function resolveParameters(
  document: OpenApiDocument,
  operation: OpenApiRecord,
  inherited: unknown[] = []
) {
  if (operation.parameters !== undefined && !Array.isArray(operation.parameters)) return null
  const merged = new Map<string, unknown>()
  for (const value of inherited) {
    const parameter = resolveObject(document, value)
    if (parameter) merged.set(`${parameter.in}:${parameter.name}`, value)
  }
  for (const value of (operation.parameters as unknown[] | undefined) ?? []) {
    const parameter = resolveObject(document, value)
    if (parameter) merged.set(`${parameter.in}:${parameter.name}`, value)
  }
  const parameters: OpenApiParameter[] = []
  for (const value of merged.values()) {
    const parameter = resolveObject(document, value)
    if (!parameter || !['path', 'query'].includes(String(parameter.in))) {
      if (record(value)?.required === true) return null
      continue
    }
    const location = parameter.in as OpenApiParameter['in']
    const schema = resolveSchema(document, parameter.schema)
    const styleValue = parameter.style
    const style =
      styleValue === undefined
        ? location === 'query'
          ? 'form'
          : 'simple'
        : styleValue === 'form' || styleValue === 'simple'
          ? styleValue
          : null
    if (
      !style ||
      (location === 'query' && (style !== 'form' || schema.type === 'object')) ||
      (location === 'path' && style !== 'simple')
    ) {
      return null
    }
    parameters.push({
      name: String(parameter.name ?? ''),
      in: location,
      required: parameter.required === true || location === 'path',
      style,
      explode: parameter.explode === undefined ? style === 'form' : parameter.explode === true,
      ...(typeof parameter.description === 'string' ? { description: parameter.description } : {}),
      schema,
    })
  }
  return parameters
}

function isExcludedOperation(path: string, method: OpenApiMethod) {
  const normalized = path.toLowerCase()
  if (
    normalized === '/api/v1/system/llm-config' ||
    normalized.startsWith('/api/v1/system/llm-config/')
  ) {
    return true
  }
  if (excludedPaths.some((prefix) => normalized.startsWith(prefix))) return true
  const userPasswordReset =
    method === 'post' && /^\/api\/v1\/system\/users\/\{[^}]+\}\/reset-password$/.test(normalized)
  if (/\/(password|2fa|recovery|secret|token)(?:\/|$)/.test(normalized) && !userPasswordReset) {
    return true
  }
  return false
}

function getOperationMode(
  operation: OpenApiOperation,
  settings: Awaited<ReturnType<typeof getAiAgentOpenApiToolSettings>>
) {
  const configuredMode = settings.methodModes[operation.method]
  if (configuredMode === 'disabled') return configuredMode
  if (operation.aiRisk === 'sensitive') return 'confirm' as const
  return configuredMode
}

function normalizeOperationId(value: unknown) {
  const normalized = String(value ?? '')
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
  return normalized || 'operation'
}

function operationToolName(method: OpenApiMethod, operation: OpenApiRecord, path: string) {
  const id = normalizeOperationId(operation.operationId ?? `${method}_${path}`)
  return `openapi_${method}_${id}`.slice(0, 120)
}

function buildOperations(document: OpenApiDocument): OpenApiOperation[] {
  const paths = record(document.paths)
  if (!paths) return []
  const result: OpenApiOperation[] = []
  const names = new Set<string>()
  for (const [path, pathItemValue] of Object.entries(paths)) {
    if (!path.startsWith('/api/v1/') || path.includes('..')) continue
    const pathItem = record(pathItemValue)
    if (!pathItem) continue
    for (const method of methods) {
      const operation = record(pathItem[method])
      if (
        !operation ||
        !isBearerSecured(document, operation) ||
        isExcludedOperation(path, method) ||
        !supportsJsonResponse(document, operation)
      ) {
        continue
      }
      const inheritedParameters = Array.isArray(pathItem.parameters) ? pathItem.parameters : []
      const parameters = resolveParameters(document, operation, inheritedParameters)
      const requestBody = getJsonRequestBody(document, operation)
      if (parameters === null || requestBody === null || (method === 'get' && requestBody)) continue
      const operationId = String(operation.operationId ?? `${method}_${path}`)
      const name = operationToolName(method, operation, path)
      if (names.has(name)) continue
      names.add(name)
      result.push({
        name,
        method: method.toUpperCase() as Uppercase<OpenApiMethod>,
        path,
        aiRisk: requiresManualApproval(method.toUpperCase(), operation['x-ai-risk'])
          ? 'sensitive'
          : 'standard',
        operationId,
        summary: String(operation.summary ?? operationId),
        description: String(operation.description ?? ''),
        parameters,
        ...(requestBody ? { requestBody } : {}),
      })
    }
  }
  return result
}

function getRequestBodyProperties(operation: OpenApiOperation) {
  const schema = record(operation.requestBody?.schema)
  const properties = record(schema?.properties)
  if (!schema || schema.type !== 'object' || !properties) return null
  if (Object.keys(properties).some((name) => ['path', 'query', 'body'].includes(name))) return null
  const required = Array.isArray(schema.required)
    ? schema.required.filter((name): name is string => typeof name === 'string')
    : []
  if (operation.requestBody?.required && !required.length) return null
  return { properties, required }
}

function canFlattenQueryParameters(operation: OpenApiOperation) {
  const queryParameters = operation.parameters.filter(({ in: location }) => location === 'query')
  const bodyProperties = getRequestBodyProperties(operation)?.properties ?? {}
  const reservedNames = new Set(['path', 'query', 'body', ...Object.keys(bodyProperties)])
  return queryParameters.every(({ name }) => !reservedNames.has(name))
}

function parameterSchema(parameter: OpenApiParameter) {
  return parameter.description && !parameter.schema.description
    ? { ...parameter.schema, description: parameter.description }
    : parameter.schema
}

function operationSchema(operation: OpenApiOperation) {
  const properties: Record<string, unknown> = {}
  const required: string[] = []
  const pathParameters = operation.parameters.filter(({ in: location }) => location === 'path')
  const queryParameters = operation.parameters.filter(({ in: location }) => location === 'query')
  for (const [key, parameters] of [['path', pathParameters]] as const) {
    if (!parameters.length) continue
    const parameterProperties = Object.fromEntries(
      parameters.map((parameter) => [parameter.name, parameterSchema(parameter)])
    )
    properties[key] = {
      type: 'object',
      properties: parameterProperties,
      required: parameters.filter(({ required: isRequired }) => isRequired).map(({ name }) => name),
      additionalProperties: false,
    }
    if (parameters.some(({ required: isRequired }) => isRequired)) required.push(key)
  }
  if (queryParameters.length) {
    if (canFlattenQueryParameters(operation)) {
      for (const parameter of queryParameters) {
        properties[parameter.name] = parameterSchema(parameter)
        if (parameter.required) required.push(parameter.name)
      }
    } else {
      properties.query = {
        type: 'object',
        properties: Object.fromEntries(
          queryParameters.map((parameter) => [parameter.name, parameterSchema(parameter)])
        ),
        required: queryParameters
          .filter(({ required: isRequired }) => isRequired)
          .map(({ name }) => name),
        additionalProperties: false,
      }
      if (queryParameters.some(({ required: isRequired }) => isRequired)) required.push('query')
    }
  }
  if (operation.requestBody) {
    const requestBody = getRequestBodyProperties(operation)
    if (requestBody) {
      Object.assign(properties, requestBody.properties)
      required.push(...requestBody.required)
    } else {
      properties.body = operation.requestBody.schema
      if (operation.requestBody.required) required.push('body')
    }
  }
  return {
    type: 'object' as const,
    properties,
    required,
    additionalProperties: false,
  }
}

function validateInput(operation: OpenApiOperation, input: Record<string, unknown>) {
  const requestBody = getRequestBodyProperties(operation)
  const bodyProperties = requestBody ? Object.keys(requestBody.properties) : []
  const queryParameters = operation.parameters.filter(({ in: location }) => location === 'query')
  const flattenQuery = canFlattenQueryParameters(operation)
  const allowed = new Set([
    'path',
    'query',
    ...(requestBody ? [...bodyProperties, 'body'] : operation.requestBody ? ['body'] : []),
    ...(flattenQuery ? queryParameters.map(({ name }) => name) : []),
  ])
  if (Object.keys(input).some((key) => !allowed.has(key))) throw new Error('不支持的 API 工具参数')
  if (input.path !== undefined && !record(input.path)) throw new Error('路径参数无效')
  if (input.query !== undefined && !record(input.query)) throw new Error('查询参数无效')
  const path = record(input.path) ?? {}
  const nestedQuery = record(input.query) ?? {}
  const query = Object.fromEntries(
    queryParameters.flatMap(({ name }) => {
      if (!flattenQuery || input[name] === undefined) return []
      if (Object.hasOwn(nestedQuery, name)) throw new Error(`查询参数重复 ${name}`)
      return [[name, input[name]]]
    })
  )
  Object.assign(query, nestedQuery)
  for (const parameter of operation.parameters) {
    const source = parameter.in === 'path' ? path : query
    const value = source[parameter.name]
    if (parameter.required && (value === undefined || value === null || value === '')) {
      throw new Error(`缺少必填参数 ${parameter.name}`)
    }
  }
  const pathNames = new Set(
    operation.parameters.filter(({ in: location }) => location === 'path').map(({ name }) => name)
  )
  const queryNames = new Set(queryParameters.map(({ name }) => name))
  if (Object.keys(path).some((name) => !pathNames.has(name))) throw new Error('路径参数无效')
  if (Object.keys(query).some((name) => !queryNames.has(name))) throw new Error('查询参数无效')
  let body: unknown
  if (requestBody) {
    const flatBodyInput = Object.fromEntries(
      bodyProperties.flatMap((name) => (input[name] !== undefined ? [[name, input[name]]] : []))
    )
    const nestedBody = input.body === undefined ? undefined : record(input.body)
    if (input.body !== undefined && !nestedBody) throw new Error('请求体无效')
    if (nestedBody && Object.keys(nestedBody).some((name) => !bodyProperties.includes(name))) {
      throw new Error('请求体包含不支持的字段')
    }
    if (nestedBody && Object.keys(flatBodyInput).some((name) => Object.hasOwn(nestedBody, name))) {
      throw new Error('请求体参数重复')
    }
    const bodyInput = { ...flatBodyInput, ...nestedBody }
    body = Object.keys(bodyInput).length ? bodyInput : undefined
    if (operation.requestBody?.required && body === undefined) {
      throw new Error('缺少请求体')
    }
    if (body !== undefined) {
      for (const name of requestBody.required) {
        if ((body as Record<string, unknown>)[name] === undefined) {
          throw new Error(`缺少必填字段 ${name}`)
        }
      }
    }
  } else if (operation.requestBody) {
    body = input.body
    if (operation.requestBody.required && body === undefined) throw new Error('缺少请求体')
    const schema = record(operation.requestBody.schema)
    const bodyRecord = record(body)
    const properties = record(schema?.properties)
    if (bodyRecord && properties && schema?.additionalProperties === false) {
      if (Object.keys(bodyRecord).some((name) => !(name in properties))) {
        throw new Error('请求体包含不支持的字段')
      }
    }
    if (bodyRecord && Array.isArray(schema?.required)) {
      for (const name of schema.required) {
        if (typeof name === 'string' && !(name in bodyRecord)) {
          throw new Error(`缺少必填字段 ${name}`)
        }
      }
    }
  } else if (input.body !== undefined) {
    throw new Error('此操作不接受请求体')
  }
  return {
    path,
    query,
    ...(operation.requestBody && body !== undefined ? { body } : {}),
  }
}

function operationInputSchema(operation: OpenApiOperation) {
  const shape: Record<string, z.ZodTypeAny> = {
    path: z.record(z.unknown()).optional(),
    query: z.record(z.unknown()).optional(),
  }
  if (canFlattenQueryParameters(operation)) {
    for (const { name } of operation.parameters.filter(
      ({ in: location }) => location === 'query'
    )) {
      shape[name] = z.unknown().optional()
    }
  }
  const requestBody = getRequestBodyProperties(operation)
  if (requestBody) {
    for (const name of Object.keys(requestBody.properties)) shape[name] = z.unknown()
  } else if (operation.requestBody) {
    shape.body = z.unknown().optional()
  }
  return z
    .object(shape)
    .strict()
    .superRefine((input, context) => {
      try {
        validateInput(operation, input)
      } catch (error) {
        context.addIssue({
          code: 'custom',
          message: error instanceof Error ? error.message : 'API 工具参数无效',
        })
      }
    })
}

export function summarizeOpenApiAgentArguments(args: Record<string, unknown>) {
  const changes: Array<{ field: string; value: string }> = []
  const add = (field: string, value: unknown) => {
    if (changes.length >= 8) return
    const safe = redactAiAgentSensitiveValue({ [field]: value }) as Record<string, unknown>
    const sanitized = safe[field]
    const text =
      typeof sanitized === 'string'
        ? sanitized
        : sanitized === null || typeof sanitized !== 'object'
          ? String(sanitized)
          : JSON.stringify(sanitized)
    changes.push({ field, value: text.slice(0, 120) })
  }
  const visit = (prefix: string, value: unknown, depth: number) => {
    const item = record(value)
    if (item && depth < 2) {
      for (const [key, nested] of Object.entries(item)) visit(`${prefix}.${key}`, nested, depth + 1)
      return
    }
    if (Array.isArray(value)) {
      add(
        prefix,
        value.slice(0, 5).map((entry) => (record(entry) ? '[对象]' : String(entry)))
      )
      return
    }
    add(prefix, value)
  }
  for (const [key, value] of Object.entries(args)) visit(key, value, 0)
  return changes
}

function scalar(value: unknown) {
  if (value === null || typeof value === 'object') throw new Error('路径参数必须是标量')
  return String(value)
}

function buildRequestUrl(operation: OpenApiOperation, input: Record<string, unknown>) {
  const path = record(input.path) ?? {}
  const query = record(input.query) ?? {}
  const replacedPath = operation.path.replace(/\{([^}]+)\}/g, (_match, name: string) => {
    const value = path[name]
    if (value === undefined || value === null) throw new Error(`缺少路径参数 ${name}`)
    return encodeURIComponent(scalar(value))
  })
  const url = new URL(replacedPath, appUrl)
  const definitions = new Map(
    operation.parameters
      .filter(({ in: location }) => location === 'query')
      .map((parameter) => [parameter.name, parameter])
  )
  for (const [name, value] of Object.entries(query)) {
    const definition = definitions.get(name)
    if (!definition) throw new Error('查询参数无效')
    const values = Array.isArray(value) ? value : [value]
    const serialized = values.map((item) => scalar(item))
    if (Array.isArray(value) && definition.explode) {
      for (const item of serialized) url.searchParams.append(name, item)
    } else {
      url.searchParams.append(name, serialized.join(','))
    }
  }
  return url
}

async function readLimitedResponse(response: Response) {
  if (response.status === 204) return ''
  if (!response.headers.get('content-type')?.toLowerCase().includes('json')) {
    throw new Error('API 返回了不支持的响应类型')
  }
  const reader = response.body?.getReader()
  if (!reader) return ''
  const chunks: Uint8Array[] = []
  let size = 0
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > maxReadBytes) {
      await reader.cancel()
      throw new Error('API 响应超过工具结果上限，请缩小查询范围')
    }
    chunks.push(value)
  }
  return Buffer.concat(chunks).toString('utf8')
}

function truncateValueForToolLimit(value: unknown, maxString: number, maxArray: number): unknown {
  if (typeof value === 'string') {
    return value.length > maxString ? `${value.slice(0, maxString)}…[已截断]` : value
  }
  if (Array.isArray(value)) {
    const items = value
      .slice(0, maxArray)
      .map((item) => truncateValueForToolLimit(item, maxString, maxArray))
    if (value.length > maxArray) {
      items.push(`[已省略其余 ${value.length - maxArray} 项]`)
    }
    return items
  }
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([key, item]) => [
        key,
        truncateValueForToolLimit(item, maxString, maxArray),
      ])
    )
  }
  return value
}

function boundRedactedToolPayload(redacted: unknown): {
  data: unknown
  truncated: boolean
  hint?: string
} {
  const serialized = JSON.stringify(redacted)
  const originalBytes = Buffer.byteLength(serialized, 'utf8')
  if (originalBytes <= responseLimitBytes) {
    return { data: redacted, truncated: false }
  }
  const hint = '响应内容超过 96 KB，已自动截断。请减小 limit 或按 ID 查询单条详情以获取完整数据。'
  for (const [maxString, maxArray] of [
    [2_000, 20],
    [500, 10],
    [200, 5],
  ] as const) {
    const candidate = truncateValueForToolLimit(redacted, maxString, maxArray)
    if (Buffer.byteLength(JSON.stringify(candidate), 'utf8') <= responseLimitBytes) {
      return { data: candidate, truncated: true, hint }
    }
  }
  return {
    data: { preview: serialized.slice(0, 16_000), originalBytes },
    truncated: true,
    hint,
  }
}

function errorMessage(payload: unknown, status: number) {
  const value = redactAiAgentSensitiveValue(payload)
  const item = record(value)
  const errors = Array.isArray(item?.errors) ? item.errors : []
  const firstError = record(errors[0])
  const message = typeof firstError?.message === 'string' ? firstError.message : item?.message
  return typeof message === 'string' ? message.slice(0, 500) : `API 请求失败（HTTP ${status}）`
}

async function auditOperation(input: {
  ctx: HttpContext
  userId: number
  operation: OpenApiOperation
  outcome: 'success' | 'failure' | 'denied'
  status?: number
  startedAt: number
}) {
  try {
    await recordAuditEvent(input.ctx, {
      actorUserId: input.userId,
      source: 'ai_agent',
      outcome: input.outcome,
      ...(input.outcome === 'success' ? {} : { reasonCode: 'openapi_operation_failed' }),
      action: `agent.openapi_${input.operation.method.toLowerCase()}`,
      targetType: 'openapi_operation',
      targetId: input.operation.operationId,
      metadata: {
        method: input.operation.method,
        path: input.operation.path,
        ...(input.status === undefined ? {} : { status: input.status }),
        durationMs: Math.round(performance.now() - input.startedAt),
      },
    })
  } catch (error) {
    logger.warn(
      { err: error, operationId: input.operation.operationId },
      'OpenAPI tool audit failed'
    )
  }
}

export function validateOpenApiAgentInput(
  operation: OpenApiOperation,
  input: Record<string, unknown>
) {
  return validateInput(operation, input)
}

let cachedOpenApiOperationsPromise: Promise<OpenApiOperation[]> | null = null

export function getOpenApiAgentOperations(): Promise<OpenApiOperation[]> {
  cachedOpenApiOperationsPromise ??= openapi
    .buildDocument()
    .then(buildOperations)
    .catch((error) => {
      cachedOpenApiOperationsPromise = null
      throw error
    })
  return cachedOpenApiOperationsPromise
}

export function isOpenApiAgentToolName(name: string) {
  return name.startsWith('openapi_')
}

export async function getOpenApiAgentOperation(name: string) {
  if (!isOpenApiAgentToolName(name)) return null
  const operations = await getOpenApiAgentOperations()
  return operations.find((operation) => operation.name === name) ?? null
}

export async function isOpenApiAgentToolInConfirmMode(name: string) {
  const operation = await getOpenApiAgentOperation(name)
  if (!operation) return false
  const settings = await getAiAgentOpenApiToolSettings()
  return settings.enabled && getOperationMode(operation, settings) === 'confirm'
}

export async function executeOpenApiAgentOperation(input: {
  operation: OpenApiOperation
  args: Record<string, unknown>
  ctx: HttpContext
  userId: number
  signal?: AbortSignal
  onCredentialDisclosure?: (credential: {
    kind: 'api_key' | 'password'
    value: string
    label: string
  }) => void | Promise<void>
  allowCredentialReturn?: boolean
}) {
  const { operation, args, ctx, userId, signal } = input
  const createsApiKey = operation.method === 'POST' && operation.path === '/api/v1/api-keys'
  const createsUser = operation.method === 'POST' && operation.path === '/api/v1/system/users'
  const resetsUserPassword =
    operation.method === 'POST' &&
    /^\/api\/v1\/system\/users\/\{[^}]+\}\/reset-password$/.test(operation.path)
  if (
    (createsApiKey || createsUser || resetsUserPassword) &&
    !input.onCredentialDisclosure &&
    !input.allowCredentialReturn
  ) {
    throw new Error('创建或重置凭证需要通过安全披露流程执行')
  }
  const normalizedArgs = validateInput(operation, args)
  const authorization = ctx.request.header('authorization')
  if (!authorization || !/^Bearer\s+\S+$/i.test(authorization)) {
    throw new AiAgentPermissionDeniedError('当前助手请求没有可转发的用户 Bearer Token')
  }

  const startedAt = performance.now()
  let status: number | undefined
  let audited = false
  try {
    const url = buildRequestUrl(operation, normalizedArgs)
    const response = await fetch(url, {
      method: operation.method,
      headers: {
        Accept: 'application/json',
        Authorization: authorization,
        ...(operation.requestBody ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(operation.requestBody ? { body: JSON.stringify(normalizedArgs.body) } : {}),
      redirect: 'manual',
      signal: signal
        ? AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)])
        : AbortSignal.timeout(timeoutMs),
    })
    status = response.status
    const text = await readLimitedResponse(response)
    const payload = text ? JSON.parse(text) : null
    if (!response.ok) {
      const outcome = response.status === 401 || response.status === 403 ? 'denied' : 'failure'
      await auditOperation({ ctx, userId, operation, outcome, status, startedAt })
      audited = true
      if (outcome === 'denied')
        throw new AiAgentPermissionDeniedError(errorMessage(payload, status))
      throw new Error(errorMessage(payload, status))
    }
    await auditOperation({ ctx, userId, operation, outcome: 'success', status, startedAt })
    audited = true
    let resultPayload = payload
    let credential: { kind: 'api_key' | 'password'; value: string; label: string } | undefined
    if (createsApiKey) {
      const envelope = record(payload)
      const data = record(envelope?.data)
      if (typeof data?.key !== 'string' || typeof data.name !== 'string') {
        throw new Error('API Key 创建响应缺少安全披露所需字段')
      }
      credential = { kind: 'api_key', value: data.key, label: data.name }
      const safeData = { ...data }
      delete safeData.key
      resultPayload = { ...envelope, data: safeData }
    } else if (createsUser || resetsUserPassword) {
      const envelope = record(payload)
      const data = record(envelope?.data)
      if (typeof data?.initialPassword !== 'string') {
        throw new Error('用户操作响应缺少安全披露所需的初始密码')
      }
      const user = record(data.user)
      const label =
        (typeof user?.email === 'string' && user.email) ||
        (typeof data.id === 'number' ? `用户 ${data.id}` : '用户')
      credential = { kind: 'password', value: data.initialPassword, label }
      const safeData = { ...data }
      delete safeData.initialPassword
      resultPayload = { ...envelope, data: safeData }
    }
    if (operation.method === 'GET' && operation.path === '/api/v1/account/profile') {
      const envelope = record(resultPayload)
      const data = record(envelope?.data)
      resultPayload = {
        ...envelope,
        data: {
          roles: Array.isArray(data?.roles)
            ? data.roles.flatMap((role) => {
                const item = record(role)
                return item && typeof item.code === 'string' && typeof item.name === 'string'
                  ? [{ code: item.code, name: item.name }]
                  : []
              })
            : [],
          permissions: Array.isArray(data?.permissions)
            ? data.permissions.filter((permission): permission is string => {
                return typeof permission === 'string'
              })
            : [],
        },
      }
    } else if (
      operation.method === 'GET' &&
      operation.path === '/api/v1/system/audit-logs' &&
      Array.isArray(record(record(resultPayload)?.data)?.items)
    ) {
      const envelope = record(resultPayload)!
      const data = record(envelope.data)!
      resultPayload = {
        ...envelope,
        data: {
          ...data,
          items: (data.items as unknown[]).map((item) => {
            const log = record(item)
            const actor = record(log?.actor)
            return {
              id: log?.id,
              action: log?.action,
              targetType: log?.targetType,
              targetId: log?.targetId,
              createdAt: log?.createdAt,
              actor: actor ? { fullName: actor.fullName } : null,
            }
          }),
        },
      }
    }
    if (credential && input.onCredentialDisclosure) {
      await input.onCredentialDisclosure(credential)
    }
    const bounded = boundRedactedToolPayload(redactAiAgentSensitiveValue(resultPayload))
    return {
      kind: 'api_result',
      operation: operation.operationId,
      status,
      data: bounded.data,
      ...(bounded.truncated ? { truncated: true, hint: bounded.hint } : {}),
      ...(credential && input.onCredentialDisclosure
        ? { credentialCreated: { kind: credential.kind, label: credential.label } }
        : credential
          ? { credential }
          : {}),
    }
  } catch (error) {
    if (!audited) {
      await auditOperation({ ctx, userId, operation, outcome: 'failure', status, startedAt })
    }
    throw error
  }
}

const readGuidance: Record<string, string> = {
  '/api/v1/account/profile':
    'Only describes the signed-in user. It cannot establish another user’s identity or a named role’s grants.',
  '/api/v1/system/users':
    'Use for managed users. Match the requested ID in returned items. An empty final page ends the search. Do not substitute the current profile or documentation.',
  '/api/v1/system/roles':
    'Use for grants of a named role. Match the role code or name, then resolve its permissionIds through the permission catalog if names are needed. If no role matches or the request fails, report that the grants are unverified.',
  '/api/v1/system/permissions':
    'Lists permission definitions. Only infer a role assignment from an explicit role match or permission IDs returned for that role.',
}

export function describeOpenApiTool(
  operation: OpenApiOperation,
  mode: 'direct' | 'confirm'
): Pick<AgentTool, 'name' | 'description' | 'parameters' | 'executionMode'> {
  return {
    name: operation.name,
    description: [
      operation.summary,
      operation.description,
      operation.method === 'GET' && readGuidance[operation.path],
      operation.method === 'GET' &&
        readGuidance[operation.path] &&
        operation.path !== '/api/v1/account/profile' &&
        '若 items 为空且没有下一页，直接报告未找到匹配记录。不要换条件重复查询或用其他来源推断。',
      `HTTP ${operation.method} ${operation.path}.`,
      mode === 'confirm'
        ? 'Requires user confirmation before execution.'
        : 'Executes directly after the backend API checks the current user permissions.',
    ]
      .filter(Boolean)
      .join(' '),
    parameters: operationSchema(operation),
    executionMode: operation.method === 'GET' ? 'parallel' : 'sequential',
  }
}

export async function listEnabledOpenApiToolDomains(
  input: Pick<AiAgentToolContext, 'auditContext' | 'capabilityMode' | 'enabledToolNames'>
): Promise<string[]> {
  if (
    input.enabledToolNames?.length === 0 ||
    !input.auditContext ||
    (input.capabilityMode !== undefined && input.capabilityMode !== 'full') ||
    !/^Bearer\s+\S+$/i.test(input.auditContext.request.header('authorization') ?? '')
  ) {
    return []
  }
  const settings = await getAiAgentOpenApiToolSettings()
  if (!settings.enabled) return []
  const operations = await getOpenApiAgentOperations()
  const domains = new Set<string>()
  for (const operation of operations) {
    if (getOperationMode(operation, settings) === 'disabled') continue
    const segments = operation.path
      .replace(/^\/api\/v1\//, '')
      .split('/')
      .filter((segment) => segment && !segment.startsWith('{') && !segment.startsWith(':'))
    if (segments.length) {
      domains.add(segments.slice(0, 2).join('/'))
    }
  }
  return [...domains].sort()
}

export async function createOpenApiAgentTools(input: AiAgentToolContext): Promise<AgentTool[]> {
  if (
    !input.auditContext ||
    (input.capabilityMode !== undefined && input.capabilityMode !== 'full') ||
    !/^Bearer\s+\S+$/i.test(input.auditContext.request.header('authorization') ?? '')
  ) {
    return []
  }
  const settings = await getAiAgentOpenApiToolSettings()
  if (!settings.enabled) return []
  const operations = await getOpenApiAgentOperations()
  return operations.flatMap((operation) => {
    const mode = getOperationMode(operation, settings)
    if (mode === 'disabled') return []
    const schema = operationInputSchema(operation)
    const prepareConfirmation =
      mode === 'confirm'
        ? async (args: Record<string, unknown>) => {
            const currentSettings = await getAiAgentOpenApiToolSettings()
            if (
              !currentSettings.enabled ||
              getOperationMode(operation, currentSettings) !== 'confirm'
            ) {
              throw new Error('OpenAPI 工具执行策略已更改，请重新发起')
            }
            const normalizedArgs = validateInput(operation, args)
            return proposeAiAgentAction({
              action: 'call_builtin_tool',
              actionInput: {
                toolName: operation.name,
                arguments: normalizedArgs,
                knowledgeCatalogDocumentIds: [],
                ...(input.capabilityMode ? { capabilityMode: input.capabilityMode } : {}),
              },
              conversationId: input.conversationId,
              userId: input.userId,
              agentRunId: input.agentRunId,
            })
          }
        : undefined
    return createAiAgentTool(
      async (args) => {
        if (!input.auditContext) throw new Error('缺少 Agent 审计上下文')
        const currentSettings = await getAiAgentOpenApiToolSettings()
        if (!currentSettings.enabled || getOperationMode(operation, currentSettings) !== 'direct') {
          throw new Error('OpenAPI 工具执行策略已更改，请重新发起')
        }
        return executeOpenApiAgentOperation({
          operation,
          args,
          ctx: input.auditContext,
          userId: input.userId,
          signal: input.signal,
          onCredentialDisclosure: input.onCredentialDisclosure,
        })
      },
      {
        ...describeOpenApiTool(operation, mode),
        schema,
        exposure: 'deferred',
        ...(prepareConfirmation ? { prepareConfirmation } : {}),
      }
    )
  })
}
