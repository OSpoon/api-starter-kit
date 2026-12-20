import router from '@adonisjs/core/services/router'

import { middleware } from '#start/kernel'

const AiAutomationManagementController = () =>
  import('#controllers/ai_automations/management_controller')
const AiAutomationRunsController = () => import('#controllers/ai_automations/runs_controller')
const AiAutomationsController = () =>
  import('#controllers/ai_automations/ai_automations_controller')
const AiWorkflowsController = () => import('#controllers/ai_workflows_controller')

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
}
