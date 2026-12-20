import router from '@adonisjs/core/services/router'

import { middleware } from '#start/kernel'

const AiEvaluationRunsController = () => import('#controllers/ai_evaluations/runs_controller')
const AiEvaluationsController = () =>
  import('#controllers/ai_evaluations/ai_evaluations_controller')

export function registerAiEvaluationRoutes() {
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
}
