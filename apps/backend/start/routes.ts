import router from '@adonisjs/core/services/router'

import { registerAiAgentConfigRoutes } from '#start/routes/ai_agent_config'
import { registerAiChatCapabilityRoutes } from '#start/routes/ai_chat'
import { registerAiEvaluationRoutes } from '#start/routes/ai_evaluations'
import { registerAiKnowledgeRoutes } from '#start/routes/ai_knowledge'
import { registerAiOrchestrationRoutes } from '#start/routes/ai_orchestration'
import { registerCoreSystemRoutes, registerHealthRoutes } from '#start/routes/core_system'
import { registerImChannelRoutes } from '#start/routes/im_channels'
import { registerNl2sqlRoutes } from '#start/routes/nl2sql'
import { registerOpenApiDocsRoutes } from '#start/routes/openapi_docs'

registerHealthRoutes()
registerOpenApiDocsRoutes()

router
  .group(() => {
    // Core system capabilities (auth, account, RBAC, API keys, system status, audit logs, media)
    registerCoreSystemRoutes()

    // Optional capabilities (comment out or remove when a new project does not need them)
    registerImChannelRoutes()
    registerAiChatCapabilityRoutes()
    registerAiAgentConfigRoutes()
    registerAiKnowledgeRoutes()
    registerAiOrchestrationRoutes()
    registerAiEvaluationRoutes()
    registerNl2sqlRoutes()
  })
  .prefix('/api/v1')
