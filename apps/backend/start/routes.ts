import router from '@adonisjs/core/services/router'
import openapi from '@foadonis/openapi/services/main'
import YAML from 'yaml'

import { appName } from '#config/app'
import { controllers } from '#generated/controllers'
import { middleware } from '#start/kernel'

const ApiKeysController = () => import('#controllers/api_keys/api_keys_controller')
const BackendLogsController = () => import('#controllers/backend_logs/backend_logs_controller')
const DashboardController = () => import('#controllers/dashboard/dashboard_controller')
const HealthController = () => import('#controllers/health/health_controller')
const AiChatController = () => import('#controllers/ai_chat/ai_chat_controller')
const AiChatSupportController = () => import('#controllers/ai_chat/support_controller')
const AiChatConfirmationController = () => import('#controllers/ai_chat/confirmation_controller')
const AiChatMessagesController = () => import('#controllers/ai_chat/messages_controller')
const AiChatMessageSendingController = () =>
  import('#controllers/ai_chat/message_sending_controller')
const ChannelIdentitiesController = () =>
  import('#controllers/channel_identities/channel_identities_controller')
const AuditLogsController = () => import('#controllers/audit_logs/audit_logs_controller')
const GithubOauthController = () => import('#controllers/github_oauth/github_oauth_controller')
const GithubOauthLoginController = () => import('#controllers/github_oauth/login_controller')
const KnowledgeDocumentsController = () =>
  import('#controllers/knowledge_documents/knowledge_documents_controller')
const KnowledgeDocumentIngestionController = () =>
  import('#controllers/knowledge_documents/ingestion_controller')
const PermissionsController = () => import('#controllers/permissions/permissions_controller')
const RolesController = () => import('#controllers/roles/roles_controller')
const TwoFactorAuthController = () =>
  import('#controllers/two_factor_auth/two_factor_auth_controller')
const UsersController = () => import('#controllers/users/users_controller')
const UserSecurityController = () => import('#controllers/users/security_controller')
const SystemStatusController = () => import('#controllers/system_status/system_status_controller')
const LlmConfigurationsController = () =>
  import('#controllers/llm_configurations/llm_configurations_controller')
const AgentConfigurationsController = () =>
  import('#controllers/agent_configurations/agent_configurations_controller')
const AgentSkillsController = () => import('#controllers/agent_configurations/skills_controller')
const AgentExtensionsController = () =>
  import('#controllers/agent_configurations/extensions_controller')
const AgentMcpConfigurationsController = () =>
  import('#controllers/agent_configurations/mcp_controller')
const AgentMcpToolsController = () => import('#controllers/agent_configurations/tools_controller')
const ImConfigurationsController = () =>
  import('#controllers/im_configurations/im_configurations_controller')
const AiEvaluationsController = () =>
  import('#controllers/ai_evaluations/ai_evaluations_controller')
const AiEvaluationRunsController = () => import('#controllers/ai_evaluations/runs_controller')
const AiAutomationsController = () =>
  import('#controllers/ai_automations/ai_automations_controller')
const AiWorkflowsController = () => import('#controllers/ai_workflows_controller')
const AiAutomationRunsController = () => import('#controllers/ai_automations/runs_controller')
const AiAutomationManagementController = () =>
  import('#controllers/ai_automations/management_controller')
const MediaImagesController = () => import('#controllers/media_images/media_images_controller')

function registerAiChatRoutes(mode: 'user' | 'api-key' | 'embed') {
  const isApiKey = mode !== 'user'
  const prefix =
    mode === 'api-key' ? 'integrations/ai-chat' : `${mode === 'embed' ? 'embed' : ''}/ai-chat`
  const group = router
    .group(() => {
      router.get('skills', [AiChatSupportController, 'skills'])
      router.get('conversations', [AiChatController, 'index'])
      router
        .get('usage', [AiChatSupportController, 'usage'])
        .use(middleware.permission(['ai-usage:read']))
      router.post('conversations', [AiChatController, 'store'])
      router.get('conversations/:id', [AiChatController, 'show'])
      if (mode === 'user') {
        router.patch('conversations/:id/approval-mode', [AiChatController, 'updateApprovalMode'])
      }
      router.post('transcribe', [AiChatSupportController, 'transcribe'])
      router
        .post('speech', [AiChatSupportController, 'speech'])
        .use(middleware.throttle({ max: 5, windowSeconds: 60, key: 'ip' }))
      router.post('conversations/:id/messages', [AiChatMessageSendingController, 'sendMessage'])
      router.post('conversations/:id/stop', [AiChatMessagesController, 'stopMessage'])
      router.get('conversations/:id/messages/:messageId/image', [
        AiChatMessagesController,
        'showMessageImage',
      ])
      router.post('conversations/:id/steer', [AiChatMessagesController, 'steer'])
      router.post('conversations/:id/follow-up', [AiChatMessagesController, 'followUp'])
      router.post('conversations/:id/confirmations/:confirmationId/confirm', [
        AiChatConfirmationController,
        'confirmAiAgentAction',
      ])
      router.post('conversations/:id/confirmations/:confirmationId/cancel', [
        AiChatConfirmationController,
        'cancelAiAgentAction',
      ])
      if (!isApiKey) {
        router.post('conversations/:id/confirmations/:confirmationId/confirm/stream', [
          AiChatConfirmationController,
          'confirmAiAgentActionStream',
        ])
        router.post('conversations/:id/confirmations/:confirmationId/cancel/stream', [
          AiChatConfirmationController,
          'cancelAiAgentActionStream',
        ])
      }
      router.delete('conversations/:id', [AiChatController, 'destroy'])
    })
    .prefix(prefix)

  if (mode === 'api-key') {
    group.as('integrations.ai_chat')
    group.use(middleware.apiKey())
    group.use(middleware.throttle({ max: 20, windowSeconds: 60, key: 'ip' }))
    return
  }

  if (mode === 'embed') {
    group.as('embed.ai_chat')
    group.use(middleware.embedApiKey())
    group.use(middleware.throttle({ max: 20, windowSeconds: 60, key: 'ip' }))
    return
  }

  group.use(middleware.auth())
  group.use(middleware.throttle({ max: 20, windowSeconds: 60, key: 'user' }))
}

router.get('/api/v1/health', [HealthController, 'show'])
router.get('/api/v1/health/ready', [HealthController, 'ready'])
router.get('/api/v1/metrics', [HealthController, 'metrics'])

// OpenAPI docs (Scalar UI) are served directly by the backend on its own port.
// Enable via OPENAPI_DOCS_ENABLED=true; the route is not registered when disabled.
if (process.env.OPENAPI_DOCS_ENABLED === 'true') {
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

router
  .group(() => {
    router
      .group(() => {
        router.post('signup', [controllers.newAccount.NewAccount, 'store']).as('signup')
        router.post('login', [controllers.accessTokens.AccessTokens, 'store']).as('login')
        router.get('github', [GithubOauthController, 'redirect']).as('github.redirect')
        router.get('github/callback', [GithubOauthController, 'callback']).as('github.callback')
        router
          .post('github/exchange', [GithubOauthLoginController, 'exchange'])
          .as('github.exchange')
        router
          .post('github/complete', [GithubOauthLoginController, 'complete'])
          .as('github.complete')
        router.post('2fa/verify', [TwoFactorAuthController, 'verify']).as('two_factor.verify')
      })
      .prefix('auth')
      .as('auth')
      .use(middleware.throttle({ max: 10, windowSeconds: 60, key: 'ip', shared: true }))

    router
      .group(() => {
        router.get('profile', [controllers.profile.Profile, 'show'])
        router.put('password', [controllers.profile.Profile, 'changePassword'])
        router
          .post('github/unlink', [controllers.profile.Profile, 'unlinkGithub'])
          .as('github.unlink')
        router.post('2fa/generate', [TwoFactorAuthController, 'generate']).as('two_factor.generate')
        router.post('2fa/enable', [TwoFactorAuthController, 'enable']).as('two_factor.enable')
        router.post('2fa/disable', [controllers.profile.Profile, 'disableTwoFactor'])
        router
          .post('channel-identities/bind', [ChannelIdentitiesController, 'bind'])
          .use(middleware.throttle({ max: 5, windowSeconds: 60, key: 'user' }))
        router
          .post('channel-identities/wecom/unbind', [ChannelIdentitiesController, 'unbindWecom'])
          .use(middleware.throttle({ max: 5, windowSeconds: 60, key: 'user' }))
        router
          .post('channel-identities/feishu/unbind', [ChannelIdentitiesController, 'unbindFeishu'])
          .use(middleware.throttle({ max: 5, windowSeconds: 60, key: 'user' }))
        router
          .post('channel-identities/dingtalk/unbind', [
            ChannelIdentitiesController,
            'unbindDingtalk',
          ])
          .use(middleware.throttle({ max: 5, windowSeconds: 60, key: 'user' }))
        router.post('logout', [controllers.accessTokens.AccessTokens, 'destroy'])
        router.post('github/link', [GithubOauthController, 'beginLink']).as('github.link')
      })
      .prefix('account')
      .as('profile')
      .use(middleware.auth())
      .use(middleware.throttle({ max: 30, windowSeconds: 60, key: 'user' }))

    router
      .get('dashboard/overview', [DashboardController, 'overview'])
      .use(middleware.auth())
      .use(middleware.permission(['dashboard:view']))

    router
      .get('api-keys', [ApiKeysController, 'index'])
      .use(middleware.auth())
      .use(middleware.permission(['api-keys:read']))
    router
      .post('api-keys', [ApiKeysController, 'store'])
      .use(middleware.auth())
      .use(middleware.permission(['api-keys:create']))
    router
      .put('api-keys/:id', [ApiKeysController, 'update'])
      .use(middleware.auth())
      .use(middleware.permission(['api-keys:update']))
    router
      .delete('api-keys/:id', [ApiKeysController, 'destroy'])
      .use(middleware.auth())
      .use(middleware.permission(['api-keys:delete']))

    router
      .group(() => {
        router.get('ai-evaluations', [AiEvaluationsController, 'index'])
        router.get('ai-evaluations/runs', [AiEvaluationRunsController, 'runsIndex'])
        router.get('ai-evaluations/:id/history', [AiEvaluationRunsController, 'caseHistory'])
        router.get('ai-evaluation-runs/:id', [AiEvaluationRunsController, 'showRun'])
      })
      .prefix('system')
      .use(middleware.auth())
      .use(middleware.permission(['ai-evaluations:read']))

    router
      .group(() => {
        router.post('ai-evaluations/import-conversation', [
          AiEvaluationsController,
          'importConversation',
        ])
        router.post('ai-evaluations', [AiEvaluationsController, 'store'])
        router.put('ai-evaluations/:id', [AiEvaluationsController, 'update'])
        router.delete('ai-evaluations/:id', [AiEvaluationsController, 'destroy'])
      })
      .prefix('system')
      .use(middleware.auth())
      .use(middleware.permission(['ai-evaluations:manage']))

    router
      .post('system/ai-evaluations/runs', [AiEvaluationRunsController, 'run'])
      .use(middleware.auth())
      .use(middleware.permission(['ai-evaluations:run']))
      .use(middleware.throttle({ max: 3, windowSeconds: 60, key: 'user' }))

    router
      .group(() => {
        router
          .get('ai-automations', [AiAutomationsController, 'index'])
          .use(middleware.permission(['ai-automations:read']))
        router
          .post('ai-automations/preview', [AiAutomationsController, 'preview'])
          .use(middleware.permission(['ai-automations:manage']))
        router
          .get('ai-automations/:id', [AiAutomationRunsController, 'show'])
          .use(middleware.permission(['ai-automations:read']))
        router
          .post('ai-automations', [AiAutomationManagementController, 'store'])
          .use(middleware.permission(['ai-automations:manage']))
        router
          .put('ai-automations/:id', [AiAutomationManagementController, 'update'])
          .use(middleware.permission(['ai-automations:manage']))
        router
          .patch('ai-automations/:id/enabled', [AiAutomationManagementController, 'setEnabled'])
          .use(middleware.permission(['ai-automations:manage']))
        router
          .delete('ai-automations/:id', [AiAutomationManagementController, 'destroy'])
          .use(middleware.permission(['ai-automations:manage']))
        router
          .post('ai-automations/:id/run', [AiAutomationRunsController, 'runNow'])
          .use(middleware.permission(['ai-automations:run']))
          .use(middleware.throttle({ max: 5, windowSeconds: 60, key: 'user' }))
        router
          .get('ai-workflows', [AiWorkflowsController, 'index'])
          .use(middleware.permission(['ai-workflows:read']))
        router
          .get('ai-workflows/tools', [AiWorkflowsController, 'tools'])
          .use(middleware.permission(['ai-workflows:read']))
        router
          .post('ai-workflows', [AiWorkflowsController, 'store'])
          .use(middleware.permission(['ai-workflows:manage']))
        router
          .get('ai-workflows/:id', [AiWorkflowsController, 'show'])
          .use(middleware.permission(['ai-workflows:read']))
        router
          .put('ai-workflows/:id', [AiWorkflowsController, 'update'])
          .use(middleware.permission(['ai-workflows:manage']))
        router
          .delete('ai-workflows/:id', [AiWorkflowsController, 'destroy'])
          .use(middleware.permission(['ai-workflows:manage']))
        router
          .post('ai-workflows/:id/publish', [AiWorkflowsController, 'publish'])
          .use(middleware.permission(['ai-workflows:manage']))
        router
          .get('ai-workflows/:id/versions', [AiWorkflowsController, 'versions'])
          .use(middleware.permission(['ai-workflows:read']))
        router
          .post('ai-workflows/:id/rollback', [AiWorkflowsController, 'rollback'])
          .use(middleware.permission(['ai-workflows:manage']))
        router
          .post('ai-workflows/:id/run', [AiWorkflowsController, 'run'])
          .use(middleware.permission(['ai-workflows:run']))
          .use(middleware.throttle({ max: 20, windowSeconds: 60, key: 'user' }))
        router
          .get('ai-workflows/:id/runs', [AiWorkflowsController, 'runs'])
          .use(middleware.permission(['ai-workflows:read']))
        router
          .post('ai-workflows/runs/:runId/resume', [AiWorkflowsController, 'resumeRun'])
          .use(middleware.permission(['ai-workflows:run']))
          .use(middleware.throttle({ max: 20, windowSeconds: 60, key: 'user' }))
        router
          .post('ai-workflows/runs/:runId/cancel', [AiWorkflowsController, 'cancelRun'])
          .use(middleware.permission(['ai-workflows:run']))
      })
      .prefix('system')
      .use(middleware.auth())

    router
      .group(() => {
        router
          .get('llm-config', [LlmConfigurationsController, 'show'])
          .as('llm-config.legacy.show')
          .use(middleware.permission(['agent-config:read']))
        router
          .put('llm-config', [LlmConfigurationsController, 'update'])
          .as('llm-config.legacy.update')
          .use(middleware.permission(['agent-config:update']))
        router
          .post('llm-config/test', [LlmConfigurationsController, 'test'])
          .as('llm-config.legacy.test')
          .use(middleware.permission(['agent-config:update']))
        router
          .get('agent-config', [AgentConfigurationsController, 'show'])
          .use(middleware.permission(['agent-config:read']))
        router
          .put('agent-config', [AgentConfigurationsController, 'updateConfiguration'])
          .use(middleware.permission(['agent-config:update']))
        router
          .put('agent-config/mineru', [AgentConfigurationsController, 'updateMineruConfiguration'])
          .use(middleware.permission(['agent-config:update']))
        router
          .get('agent-config/llm', [LlmConfigurationsController, 'show'])
          .as('agent-config.llm.show')
          .use(middleware.permission(['agent-config:read']))
        router
          .get('agent-config/llm/tts/reference-audio', [
            LlmConfigurationsController,
            'ttsReferenceAudio',
          ])
          .as('agent-config.llm.tts-reference-audio')
          .use(middleware.permission(['agent-config:read']))
        router
          .put('agent-config/llm', [LlmConfigurationsController, 'update'])
          .as('agent-config.llm.update')
          .use(middleware.permission(['agent-config:update']))
        router
          .put('agent-config/llm/tts', [LlmConfigurationsController, 'updateTts'])
          .as('agent-config.llm.update-tts')
          .use(middleware.permission(['agent-config:update']))
        router
          .post('agent-config/llm/test', [LlmConfigurationsController, 'test'])
          .as('agent-config.llm.test')
          .use(middleware.permission(['agent-config:update']))
        router
          .get('agent-config/skills', [AgentSkillsController, 'skills'])
          .use(middleware.permission(['agent-config:read']))
        router
          .get('agent-config/extensions', [AgentExtensionsController, 'extensions'])
          .use(middleware.permission(['agent-config:read']))
        router
          .post('agent-config/extensions', [AgentExtensionsController, 'installExtension'])
          .use(middleware.permission(['agent-config:update']))
        router
          .delete('agent-config/extensions', [AgentExtensionsController, 'removeExtension'])
          .use(middleware.permission(['agent-config:update']))
        router
          .post('agent-config/skills', [AgentSkillsController, 'installSkills'])
          .use(middleware.permission(['agent-config:update']))
        router
          .post('agent-config/skills/zip', [AgentSkillsController, 'installSkillZip'])
          .use(middleware.permission(['agent-config:update']))
        router
          .put('agent-config/skills/:code', [AgentSkillsController, 'updateSkill'])
          .use(middleware.permission(['agent-config:update']))
        router
          .delete('agent-config/skills/:code', [AgentSkillsController, 'removeSkill'])
          .use(middleware.permission(['agent-config:update']))
        router
          .get('agent-config/mcp-servers', [AgentMcpConfigurationsController, 'mcpServers'])
          .use(middleware.permission(['agent-config:read']))
        router
          .get('agent-config/mcp-servers/configuration', [
            AgentMcpConfigurationsController,
            'mcpConfiguration',
          ])
          .use(middleware.permission(['agent-config:read']))
        router
          .put('agent-config/mcp-servers/configuration', [
            AgentMcpConfigurationsController,
            'updateMcpConfiguration',
          ])
          .use(middleware.permission(['agent-config:update']))
        router
          .put('agent-config/mcp-servers/:id', [
            AgentMcpConfigurationsController,
            'updateMcpServer',
          ])
          .use(middleware.permission(['agent-config:update']))
        router
          .put('agent-config/mcp-servers/:id/tool-execution-mode', [
            AgentMcpToolsController,
            'updateMcpToolExecutionMode',
          ])
          .use(middleware.permission(['agent-config:update']))
        router
          .post('agent-config/mcp-servers/:id/discover', [
            AgentMcpToolsController,
            'discoverMcpTools',
          ])
          .use(middleware.permission(['agent-config:update']))
        router
          .get('im-config', [ImConfigurationsController, 'index'])
          .use(middleware.permission(['im-config:read']))
        router
          .post('im-config', [ImConfigurationsController, 'store'])
          .use(middleware.permission(['im-config:update']))
        router
          .put('im-config/:id', [ImConfigurationsController, 'update'])
          .use(middleware.permission(['im-config:update']))
      })
      .prefix('system')
      .use(middleware.auth())

    router
      .group(() => {
        router.get('knowledge-documents', [KnowledgeDocumentsController, 'index'])
      })
      .prefix('system')
      .use(middleware.auth())
      .use(middleware.permission(['knowledge:read']))

    router
      .group(() => {
        router.post('knowledge-documents/metadata-preview', [
          KnowledgeDocumentIngestionController,
          'metadataPreview',
        ])
        router.post('knowledge-documents', [KnowledgeDocumentIngestionController, 'store'])
        router.post('knowledge-documents/batch', [
          KnowledgeDocumentIngestionController,
          'storeBatch',
        ])
        router.put('knowledge-documents/:id', [KnowledgeDocumentsController, 'update'])
        router.post('knowledge-documents/:id/reindex', [KnowledgeDocumentsController, 'reindex'])
        router.delete('knowledge-documents/:id', [KnowledgeDocumentsController, 'destroy'])
      })
      .prefix('system')
      .use(middleware.auth())
      .use(middleware.permission(['knowledge:manage']))

    router
      .group(() => {
        router
          .get('status', [SystemStatusController, 'show'])
          .use(middleware.permission(['system-status:read']))
        router
          .get('ai-overview', [SystemStatusController, 'aiOverview'])
          .use(middleware.permission(['system-status:read']))
        router
          .get('logs/live', [BackendLogsController, 'live'])
          .use(middleware.permission(['backend-logs:read']))
        router.get('users', [UsersController, 'index']).use(middleware.permission(['users:read']))
        router
          .post('users', [UsersController, 'store'])
          .use(middleware.permission(['users:create']))
        router
          .put('users/:id', [UsersController, 'update'])
          .use(middleware.permission(['users:update']))
        router
          .post('users/:id/reset-password', [UserSecurityController, 'resetPassword'])
          .use(middleware.permission(['users:update']))
        router
          .delete('users/:id', [UserSecurityController, 'destroy'])
          .use(middleware.permission(['users:delete']))
        router
          .get('roles/catalog', [RolesController, 'catalog'])
          .use(middleware.permission(['roles:read']))
        router.get('roles', [RolesController, 'index']).use(middleware.permission(['roles:read']))
        router
          .post('roles', [RolesController, 'store'])
          .use(middleware.permission(['roles:create']))
        router
          .put('roles/:id', [RolesController, 'update'])
          .use(middleware.permission(['roles:update']))
        router
          .delete('roles/:id', [RolesController, 'destroy'])
          .use(middleware.permission(['roles:delete']))
        router
          .get('permissions/catalog', [PermissionsController, 'catalog'])
          .use(middleware.permission(['permissions:read']))
        router
          .get('permissions', [PermissionsController, 'index'])
          .use(middleware.permission(['permissions:read']))
        router
          .get('audit-logs', [AuditLogsController, 'index'])
          .use(middleware.permission(['audit-logs:read']))
      })
      .prefix('system')
      .use(middleware.auth())

    router
      .post('media/images', [MediaImagesController, 'upload'])
      .use(middleware.auth())
      .use(middleware.throttle({ max: 20, windowSeconds: 60, key: 'user' }))
    router
      .get('media/images/:fileName', [MediaImagesController, 'show'])
      .use(middleware.throttle({ max: 120, windowSeconds: 60, key: 'ip' }))

    registerAiChatRoutes('user')
    registerAiChatRoutes('api-key')
    registerAiChatRoutes('embed')
  })
  .prefix('/api/v1')
