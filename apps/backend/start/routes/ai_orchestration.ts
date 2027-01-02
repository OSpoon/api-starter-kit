import router from '@adonisjs/core/services/router'

import { middleware } from '#start/kernel'

const AiAutomationManagementController = () =>
  import('#controllers/ai_automations/management_controller')
const AiAutomationRunsController = () => import('#controllers/ai_automations/runs_controller')
const AiAutomationsController = () =>
  import('#controllers/ai_automations/ai_automations_controller')

export function registerAiOrchestrationRoutes() {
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
    })
    .prefix('system')
    .use(middleware.auth())
}
