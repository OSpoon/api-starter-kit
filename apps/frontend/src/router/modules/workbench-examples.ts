import { workbenchExampleDevRoutes } from '@api-starter-kit/workbench-examples/routes'
import type { RouteRecordRaw } from 'vue-router'

export const developmentWorkbenchRoutes: RouteRecordRaw[] = [
  ...workbenchExampleDevRoutes,
  {
    path: 'markdown-editor',
    name: 'markdown-editor',
    component: () => import('@/views/MarkdownEditorDemo.vue'),
    meta: {
      title: 'markdown_editor.title',
      pageKind: 'utility',
    },
  },
]
