import type { RouteRecordRaw } from 'vue-router'

export const workbenchExampleDevRoutes: RouteRecordRaw[] = [
  {
    path: 'schema-builder',
    name: 'schema-builder',
    component: () => import('./views/SchemaBuilderDemo.vue'),
    meta: { title: 'sidebar.schema_builder', pageKind: 'utility' },
  },
  {
    path: 'sql-editor',
    name: 'sql-editor',
    component: () => import('./views/SqlEditorDemo.vue'),
    meta: { title: 'sidebar.sql_editor', pageKind: 'utility' },
  },
  {
    path: 'sql-workspace',
    name: 'sql-workspace',
    component: () => import('./views/SqlWorkspaceView.vue'),
    meta: { title: 'sidebar.sql_workspace', pageKind: 'utility' },
  },
  {
    path: 'time-picker',
    name: 'time-picker',
    component: () => import('./views/TimePickerPreviewView.vue'),
    meta: { title: 'time_picker.title', pageKind: 'utility' },
  },
]

export const workbenchExampleHelpRoutes: RouteRecordRaw[] = [
  {
    path: 'help/todo-board',
    name: 'todo-board',
    component: () => import('./todo-board/TodoBoardPage.vue'),
    meta: { title: 'todo_board.title', pageKind: 'utility' },
  },
]
