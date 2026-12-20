import router from '@adonisjs/core/services/router'
import openapi from '@foadonis/openapi/services/main'
import YAML from 'yaml'

import { appName } from '#config/app'

export function registerOpenApiDocsRoutes() {
  // OpenAPI docs (Scalar UI) are served directly by the backend on its own port.
  // Enable via OPENAPI_DOCS_ENABLED=true; the route is not registered when disabled.
  if (process.env.OPENAPI_DOCS_ENABLED !== 'true') {
    return
  }

  async function buildPublishedOpenApiDocument() {
    const document = await openapi.buildDocument()
    const publishedPrefixes = ['/api/v1/embed/ai-chat/', '/api/v1/integrations/ai-chat/']
    const paths = Object.fromEntries(
      Object.entries(document.paths).filter(([path]) =>
        publishedPrefixes.some((prefix) => path.startsWith(prefix))
      )
    ) as typeof document.paths
    // The loader retains one path per controller method; these routes share the embed handlers.
    for (const [path, pathItem] of Object.entries(paths)) {
      if (!path.startsWith('/api/v1/embed/ai-chat/') || !pathItem) continue
      const integrationPath = path.replace(
        '/api/v1/embed/ai-chat/',
        '/api/v1/integrations/ai-chat/'
      )
      paths[integrationPath] = structuredClone(pathItem)
    }
    for (const prefix of ['/api/v1/integrations/ai-chat', '/api/v1/embed/ai-chat']) {
      const operation = paths[`${prefix}/conversations/{id}/messages`]?.post
      const requestBody = operation?.requestBody
      if (requestBody && !('$ref' in requestBody)) {
        requestBody.required = true
        // ApiBody supports one media type; expose the validator's JSON variant beside multipart.
        requestBody.content['application/json'] = {
          schema: {
            type: 'object',
            properties: {
              content: { type: 'string', minLength: 1, maxLength: 8_000 },
              pdfMineruConsent: { type: 'boolean' },
              timeZone: {
                type: 'string',
                maxLength: 100,
                description: '用户浏览器的 IANA 时区标识，例如 Asia/Shanghai。',
              },
              regenerateAssistantMessageId: { type: 'number', minimum: 0, exclusiveMinimum: true },
              contextRoute: { type: 'string', maxLength: 200 },
              contextTitle: { type: 'string', maxLength: 160 },
              context: {
                type: 'object',
                required: ['route', 'title'],
                properties: {
                  route: { type: 'string', maxLength: 200 },
                  title: { type: 'string', maxLength: 160 },
                },
              },
            },
          },
        }
      }
    }
    const operationTags = {
      integration: {
        name: '外部系统集成',
        description: '供服务端系统通过 X-API-Key 调用 AI 助手能力。',
      },
      embed: {
        name: '嵌入式助手',
        description: '供网页或客户端嵌入 AI 助手；使用 X-Embed-Session 隔离会话。',
      },
    }
    const tags = new Set<string>()
    for (const [path, pathItem] of Object.entries(paths)) {
      if (!pathItem) continue
      const isEmbedPath = path.startsWith('/api/v1/embed/ai-chat/')
      const isIntegrationPath = path.startsWith('/api/v1/integrations/ai-chat/')
      if (!isEmbedPath && !isIntegrationPath) continue
      for (const method of [
        'get',
        'put',
        'post',
        'delete',
        'patch',
        'options',
        'head',
        'trace',
      ] as const) {
        const operation = pathItem[method]
        if (!operation) continue
        const tag = isEmbedPath ? operationTags.embed.name : operationTags.integration.name
        operation.tags = [tag]
        tags.add(tag)
        operation.security = isEmbedPath
          ? [{ integrationApiKey: [], embedSession: [] }]
          : [{ integrationApiKey: [] }]
        const seenParameters = new Set<string>()
        operation.parameters = (operation.parameters ?? []).filter((parameter) => {
          if ('$ref' in parameter) return true
          const key = `${parameter.in}:${parameter.name}`
          if (seenParameters.has(key)) return false
          seenParameters.add(key)
          return true
        })
        for (const parameter of operation.parameters ?? []) {
          if (
            !('$ref' in parameter) &&
            parameter.in === 'path' &&
            ['id', 'messageId', 'confirmationId'].includes(parameter.name)
          ) {
            parameter.schema = { type: 'integer', minimum: 1 }
          }
        }
      }
    }

    return {
      ...document,
      info: {
        ...document.info,
        title: appName,
        description: '全量后端 API 文档。受保护的接口仍需提供对应的用户 Bearer Token 或 API Key。',
      },
      paths,
      tags: [
        ...(document.tags ?? []),
        ...[operationTags.integration, operationTags.embed].filter(({ name }) => tags.has(name)),
      ],
    }
  }

  router
    .get('/api-docs', ({ response }) => {
      return response
        .status(200)
        .header('Content-Type', 'text/html')
        .send(openapi.generateUi('/api-docs.json'))
    })
    .as('openapi.html')
  router
    .get('/api-docs.json', async ({ response }) => {
      return response
        .status(200)
        .header('Content-Type', 'application/json')
        .send(JSON.stringify(await buildPublishedOpenApiDocument()))
    })
    .as('openapi.json')
  router
    .get('/api-docs.yaml', async ({ response }) => {
      return response
        .status(200)
        .header('Content-Type', 'application/yaml')
        .send(YAML.stringify(await buildPublishedOpenApiDocument()))
    })
    .as('openapi.yaml')
}
