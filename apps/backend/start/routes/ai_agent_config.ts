import router from '@adonisjs/core/services/router'

import { middleware } from '#start/kernel'

const AgentConfigurationsController = () =>
  import('#controllers/agent_configurations/agent_configurations_controller')
const AgentExtensionsController = () =>
  import('#controllers/agent_configurations/extensions_controller')
const AgentMcpConfigurationsController = () =>
  import('#controllers/agent_configurations/mcp_controller')
const AgentMcpToolsController = () => import('#controllers/agent_configurations/tools_controller')
const AgentSkillsController = () => import('#controllers/agent_configurations/skills_controller')
const LlmConfigurationsController = () =>
  import('#controllers/llm_configurations/llm_configurations_controller')

export function registerAiAgentConfigRoutes() {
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
        .put('agent-config/mcp-servers/:id', [AgentMcpConfigurationsController, 'updateMcpServer'])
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
    })
    .prefix('system')
    .use(middleware.auth())
}
