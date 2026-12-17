import {
  BookOpen,
  BrainCircuit,
  CalendarClock,
  ClipboardCheck,
  FileClock,
  Gauge,
  Key,
  ListTree,
  MessageSquare,
  ScrollText,
  Server,
  ShieldCheck,
  UsersRound,
  Workflow,
} from '@lucide/vue'
import type { RouteRecordRaw } from 'vue-router'

import type {} from '@/router/meta'
import { developmentWorkbenchRoutes } from '@/router/modules/workbench-examples'

const workbenchRootRoute = {
  path: '/',
  name: 'workbench',
  redirect: { name: 'dashboard' },
  component: () => import('@/layouts/AppLayout.vue'),
  meta: { requiresAuth: true },
  children: [
    {
      path: 'workbench',
      name: 'workbench-root',
      redirect: { name: 'dashboard' },
    },
    {
      path: 'dashboard',
      name: 'dashboard',
      component: () => import('@/views/DashboardView.vue'),
      meta: {
        title: 'sidebar.dashboard',
        pageKind: 'dashboard',
        permission: 'dashboard:view',
        nav: {
          group: 'sidebar.workbench',
          groupOrder: 10,
          icon: Gauge,
          order: 10,
        },
      },
    },
    {
      path: 'api-keys',
      name: 'api-keys',
      component: () => import('@/views/ApiKeysView.vue'),
      meta: {
        title: 'sidebar.api_keys',
        pageKind: 'list',
        permission: 'api-keys:read',
        nav: {
          group: 'sidebar.system_management',
          groupOrder: 32,
          icon: Key,
          order: 10,
        },
      },
    },
    {
      path: 'system/status',
      name: 'system-status',
      component: () => import('@/features/system-status/SystemStatusPage.vue'),
      meta: {
        title: 'sidebar.system_status',
        pageKind: 'dashboard',
        permission: 'system-status:read',
        nav: { group: 'sidebar.system_management', groupOrder: 32, icon: Server, order: 10 },
      },
    },
    {
      path: 'system/backend-logs',
      name: 'backend-logs',
      component: () => import('@/features/backend-logs/BackendLogsPage.vue'),
      meta: {
        title: 'sidebar.backend_logs',
        pageKind: 'utility',
        permission: 'backend-logs:read',
        nav: {
          group: 'sidebar.system_management',
          groupOrder: 32,
          icon: ScrollText,
          order: 50,
        },
      },
    },
    {
      path: 'system/agent-config',
      name: 'agent-config',
      component: () => import('@/features/agent-config/LlmConfigurationPage.vue'),
      meta: {
        title: 'sidebar.agent_config',
        pageKind: 'settings',
        permission: 'agent-config:read',
        nav: { group: 'sidebar.agent_management', groupOrder: 29, icon: BrainCircuit, order: 10 },
      },
    },
    {
      path: 'system/im-config',
      name: 'im-config',
      component: () => import('@/features/im-config/ImConfigurationPage.vue'),
      meta: {
        title: 'sidebar.im_config',
        pageKind: 'list',
        permission: 'im-config:read',
        nav: {
          group: 'sidebar.agent_management',
          groupOrder: 29,
          icon: MessageSquare,
          order: 20,
        },
      },
    },
    {
      path: 'system/users',
      name: 'users',
      component: () => import('@/views/AccessControlView.vue'),
      props: { mode: 'users' },
      meta: {
        title: 'sidebar.users',
        pageKind: 'list',
        permission: 'users:read',
        nav: {
          group: 'sidebar.permission_management',
          groupOrder: 30,
          icon: UsersRound,
          order: 10,
        },
      },
    },
    {
      path: 'system/roles',
      name: 'roles',
      component: () => import('@/views/AccessControlView.vue'),
      props: { mode: 'roles' },
      meta: {
        title: 'sidebar.roles',
        pageKind: 'list',
        permission: 'roles:read',
        nav: {
          group: 'sidebar.permission_management',
          groupOrder: 30,
          icon: ShieldCheck,
          order: 20,
        },
      },
    },
    {
      path: 'system/permissions',
      name: 'permissions',
      component: () => import('@/views/AccessControlView.vue'),
      props: { mode: 'permissions' },
      meta: {
        title: 'sidebar.permissions',
        pageKind: 'list',
        permission: 'permissions:read',
        nav: { group: 'sidebar.permission_management', groupOrder: 30, icon: ListTree, order: 30 },
      },
    },
    {
      path: 'system/audit-logs',
      name: 'audit-logs',
      component: () => import('@/views/AuditLogsView.vue'),
      meta: {
        title: 'sidebar.audit_logs',
        pageKind: 'list',
        permission: 'audit-logs:read',
        nav: { group: 'sidebar.system_management', groupOrder: 32, icon: FileClock, order: 40 },
      },
    },
    {
      path: 'system/knowledge-documents',
      name: 'knowledge-documents',
      component: () => import('@/features/knowledge/KnowledgeDocumentsPage.vue'),
      meta: {
        title: 'sidebar.knowledge_documents',
        pageKind: 'list',
        permission: 'knowledge:read',
        nav: { group: 'sidebar.agent_management', groupOrder: 29, icon: BookOpen, order: 30 },
      },
    },
    {
      path: 'system/ai-evaluations',
      name: 'ai-evaluations',
      component: () => import('@/features/ai-evaluations/AiEvaluationsPage.vue'),
      meta: {
        title: 'sidebar.ai_evaluations',
        pageKind: 'list',
        permission: 'ai-evaluations:read',
        nav: {
          group: 'sidebar.agent_management',
          groupOrder: 29,
          icon: ClipboardCheck,
          order: 40,
        },
      },
    },
    {
      path: 'system/ai-automations',
      name: 'ai-automations',
      component: () => import('@/features/ai-automations/AiAutomationsPage.vue'),
      meta: {
        title: 'sidebar.ai_automations',
        pageKind: 'list',
        permission: 'ai-automations:read',
        nav: {
          group: 'sidebar.agent_management',
          groupOrder: 29,
          icon: CalendarClock,
          order: 35,
        },
      },
    },
    {
      path: 'system/ai-workflows',
      name: 'ai-workflows',
      component: () => import('@/features/ai-workflows/AiWorkflowsPage.vue'),
      meta: {
        title: 'sidebar.ai_workflows',
        pageKind: 'list',
        permission: 'ai-workflows:read',
        nav: {
          group: 'sidebar.agent_management',
          groupOrder: 29,
          icon: Workflow,
          order: 36,
        },
      },
    },
    {
      path: 'system/ai-workflows/:id',
      name: 'ai-workflow-canvas',
      component: () => import('@/features/ai-workflows/AiWorkflowCanvasPage.vue'),
      meta: {
        title: 'sidebar.ai_workflows',
        pageKind: 'workflow',
        permission: 'ai-workflows:read',
      },
    },
    {
      path: 'help/todo-board',
      name: 'todo-board',
      component: () => import('@/features/todo-board/TodoBoardPage.vue'),
      meta: { title: 'todo_board.title', pageKind: 'utility' },
    },
    {
      path: 'profile',
      name: 'profile',
      component: () => import('@/views/ProfileView.vue'),
      meta: { title: 'sidebar.profile', pageKind: 'settings' },
    },
  ],
} satisfies RouteRecordRaw

const workbenchChildren: RouteRecordRaw[] = [...workbenchRootRoute.children]
if (import.meta.env?.DEV === true) {
  workbenchChildren.push(...developmentWorkbenchRoutes)
}

export const workbenchRoutes: RouteRecordRaw[] = [
  { ...workbenchRootRoute, children: workbenchChildren },
]

export const workbenchPermissionRoutes =
  workbenchRoutes.at(0)?.children?.filter((route) => route.meta?.permission) ?? []
