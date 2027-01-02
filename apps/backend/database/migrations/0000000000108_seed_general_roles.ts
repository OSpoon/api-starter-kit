import { BaseSchema } from '@adonisjs/lucid/schema'

const GENERAL_ROLES = [
  {
    code: 'admin',
    name: '系统管理员',
    description: '拥有除超级管理员独占能力（MCP/Skills 管理及分配超级管理员）外的全部系统权限',
    permissions: [
      'dashboard:view',
      'api-keys:read',
      'api-keys:create',
      'api-keys:update',
      'api-keys:delete',
      'users:read',
      'users:create',
      'users:update',
      'users:delete',
      'roles:read',
      'roles:create',
      'roles:update',
      'roles:delete',
      'permissions:read',
      'audit-logs:read',
      'backend-logs:read',
      'knowledge:read',
      'knowledge:manage',
      'system-status:read',
      'agent-config:read',
      'agent-config:update',
      'im-config:read',
      'im-config:update',
      'ai-usage:read',
      'ai-automations:read',
      'ai-automations:manage',
      'ai-automations:run',
      'mail-config:read',
      'mail-config:update',
    ],
  },
  {
    code: 'agent-operator',
    name: 'AI 运营',
    description: '负责维护知识库、基础 Agent/LLM/TTS 配置、IM Bot、自动化任务及查看 AI 用量',
    permissions: [
      'dashboard:view',
      'knowledge:read',
      'knowledge:manage',
      'agent-config:read',
      'agent-config:update',
      'im-config:read',
      'im-config:update',
      'ai-usage:read',
      'ai-automations:read',
      'ai-automations:manage',
      'ai-automations:run',
    ],
  },
  {
    code: 'auditor',
    name: '审计只读',
    description: '仅可查看系统状态、日志、审计记录、AI 用量及各类配置，无写入权限',
    permissions: [
      'dashboard:view',
      'system-status:read',
      'audit-logs:read',
      'backend-logs:read',
      'ai-usage:read',
      'users:read',
      'roles:read',
      'permissions:read',
      'api-keys:read',
      'knowledge:read',
      'agent-config:read',
      'im-config:read',
      'ai-automations:read',
      'mail-config:read',
    ],
  },
  {
    code: 'member',
    name: '普通成员',
    description: '可访问工作台、使用 AI 对话及检索授权知识库，无后台管理权限',
    permissions: ['dashboard:view', 'knowledge:read'],
  },
] as const

export default class extends BaseSchema {
  async up() {
    this.defer(async (db) => {
      const now = new Date()
      const allCodes = [...new Set(GENERAL_ROLES.flatMap((role) => role.permissions))]
      const permissionRows = await db
        .from('permissions')
        .whereIn('code', allCodes)
        .select('id', 'code')
      const permissionIdByCode = new Map(
        permissionRows.map((row) => [row.code as string, row.id as number])
      )

      for (const definition of GENERAL_ROLES) {
        const existing = await db.from('roles').where('code', definition.code).select('id').first()
        if (existing) {
          // Preserve customized roles when a deployment already defines this role code.
          continue
        }

        const [inserted] = await db
          .table('roles')
          .insert({
            code: definition.code,
            name: definition.name,
            description: definition.description,
            is_system: false,
            created_at: now,
            updated_at: now,
          })
          .returning('id')
        const roleId = typeof inserted === 'object' && inserted !== null ? inserted.id : inserted

        const grants = definition.permissions.map((code) => {
          const permissionId = permissionIdByCode.get(code)
          if (!permissionId) {
            throw new Error(`Missing permission "${code}" while seeding role "${definition.code}"`)
          }
          return { role_id: roleId, permission_id: permissionId, created_at: now }
        })

        if (grants.length > 0) {
          await db
            .table('role_permissions')
            .insert(grants)
            .onConflict(['role_id', 'permission_id'])
            .ignore()
        }
      }
    })
  }

  async down() {
    // Starter roles are retained on rollback so existing role assignments and customizations are not lost.
  }
}
