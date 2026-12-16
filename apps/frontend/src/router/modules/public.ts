import type { RouteRecordRaw } from 'vue-router'

export const publicRoutes: RouteRecordRaw[] = [
  {
    path: '/',
    name: 'home',
    component: () => import('@/features/website/WebsitePage.vue'),
    meta: { title: 'website.title', pageKind: 'utility' },
  },
]
