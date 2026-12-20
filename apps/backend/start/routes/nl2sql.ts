import router from '@adonisjs/core/services/router'

import { middleware } from '#start/kernel'

const DataSourcesController = () => import('#controllers/nl2sql/data_sources_controller')

export function registerNl2sqlRoutes() {
  router
    .group(() => {
      router
        .get('nl2sql/data-sources', [DataSourcesController, 'index'])
        .use(middleware.permission(['nl2sql:read']))
      router
        .post('nl2sql/data-sources', [DataSourcesController, 'store'])
        .use(middleware.permission(['nl2sql:manage']))
      router
        .put('nl2sql/data-sources/:id', [DataSourcesController, 'update'])
        .use(middleware.permission(['nl2sql:manage']))
      router
        .delete('nl2sql/data-sources/:id', [DataSourcesController, 'destroy'])
        .use(middleware.permission(['nl2sql:manage']))
      router
        .post('nl2sql/data-sources/:id/test', [DataSourcesController, 'test'])
        .use(middleware.permission(['nl2sql:manage']))
        .use(middleware.throttle({ max: 10, windowSeconds: 60, key: 'user' }))
      router
        .post('nl2sql/data-sources/:id/refresh-schema', [DataSourcesController, 'refreshSchema'])
        .use(middleware.permission(['nl2sql:manage']))
        .use(middleware.throttle({ max: 10, windowSeconds: 60, key: 'user' }))
      router
        .get('nl2sql/data-sources/:id/metadata/export', [DataSourcesController, 'exportMetadata'])
        .use(middleware.permission(['nl2sql:read']))
      router
        .post('nl2sql/data-sources/:id/metadata/import', [DataSourcesController, 'importMetadata'])
        .use(middleware.permission(['nl2sql:manage']))
        .use(middleware.throttle({ max: 10, windowSeconds: 60, key: 'user' }))
    })
    .prefix('system')
    .use(middleware.auth())
}
