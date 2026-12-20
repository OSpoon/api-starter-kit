import { Database } from '@lucide/vue'
import type { RouteRecordRaw } from 'vue-router'

export const nl2sqlRoutes: RouteRecordRaw[] = [
  {
    path: 'system/nl2sql-data-sources',
    name: 'nl2sql-data-sources',
    component: () => import('./DataSourcesPage.vue'),
    meta: {
      title: 'sidebar.nl2sql_data_sources',
      pageKind: 'list',
      permission: 'nl2sql:read',
      nav: {
        group: 'sidebar.agent_management',
        groupOrder: 29,
        icon: Database,
        order: 38,
      },
    },
  },
]
