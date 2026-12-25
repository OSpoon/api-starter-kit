import { BaseSchema } from '@adonisjs/lucid/schema'

const permissionCatalog = [
  { code: 'dashboard:view', name: '查看仪表盘', groupName: '工作台' },
  { code: 'api-keys:read', name: '查看 API 密钥', groupName: '系统管理' },
  { code: 'api-keys:create', name: '创建 AI 助手密钥', groupName: '系统管理' },
  { code: 'api-keys:update', name: '更新 API 密钥', groupName: '系统管理' },
  { code: 'api-keys:delete', name: '吊销 API 密钥', groupName: '系统管理' },
  { code: 'users:read', name: '查看用户', groupName: '权限管理' },
  { code: 'users:create', name: '创建用户', groupName: '权限管理' },
  { code: 'users:update', name: '分配用户角色', groupName: '权限管理' },
  { code: 'users:delete', name: '删除用户', groupName: '权限管理' },
  { code: 'roles:read', name: '查看角色', groupName: '权限管理' },
  { code: 'roles:create', name: '创建角色', groupName: '权限管理' },
  { code: 'roles:update', name: '编辑角色', groupName: '权限管理' },
  { code: 'roles:delete', name: '删除角色', groupName: '权限管理' },
  { code: 'permissions:read', name: '查看权限', groupName: '权限管理' },
  { code: 'audit-logs:read', name: '查看审计日志', groupName: '系统管理' },
  { code: 'backend-logs:read', name: '查看后端实时日志', groupName: '系统管理' },
  { code: 'knowledge:read', name: '检索知识库', groupName: 'Agent管理' },
  { code: 'knowledge:manage', name: '管理知识库', groupName: 'Agent管理' },
  { code: 'system-status:read', name: '查看系统状态', groupName: '系统管理' },
  { code: 'agent-config:read', name: '查看 Agent 配置', groupName: 'Agent管理' },
  { code: 'agent-config:update', name: '管理 Agent 配置', groupName: 'Agent管理' },
  { code: 'ai-usage:read', name: '查看 AI 用量', groupName: 'Agent管理' },
]

const legacyPermissionMappings = [
  { oldCode: 'llm-config:read', newCode: 'agent-config:read' },
  { oldCode: 'llm-config:update', newCode: 'agent-config:update' },
  { oldCode: 'llm-config:test', newCode: 'agent-config:update' },
]

export default class extends BaseSchema {
  async up() {
    const now = new Date()

    for (const permission of permissionCatalog) {
      await this.db
        .table('permissions')
        .insert({
          code: permission.code,
          name: permission.name,
          group_name: permission.groupName,
          is_system: true,
          created_at: now,
          updated_at: now,
        })
        .onConflict('code')
        .merge({
          name: permission.name,
          group_name: permission.groupName,
          is_system: true,
          updated_at: now,
        })
    }

    for (const mapping of legacyPermissionMappings) {
      const oldPermission = await this.db
        .from('permissions')
        .where('code', mapping.oldCode)
        .select('id')
        .first()
      if (!oldPermission) continue

      const newPermission = await this.db
        .from('permissions')
        .where('code', mapping.newCode)
        .select('id')
        .firstOrFail()
      const assignments = await this.db
        .from('role_permissions')
        .where('permission_id', oldPermission.id)
        .select('role_id', 'created_at')

      if (assignments.length) {
        await this.db
          .table('role_permissions')
          .insert(
            assignments.map((assignment) => ({
              role_id: assignment.role_id,
              permission_id: newPermission.id,
              created_at: assignment.created_at ?? now,
            }))
          )
          .onConflict(['role_id', 'permission_id'])
          .ignore()
      }

      await this.db.from('role_permissions').where('permission_id', oldPermission.id).delete()
      await this.db.from('permissions').where('id', oldPermission.id).delete()
    }
  }

  async down() {
    const now = new Date()

    for (const mapping of legacyPermissionMappings) {
      await this.db
        .table('permissions')
        .insert({
          code: mapping.oldCode,
          name:
            mapping.oldCode === 'llm-config:read'
              ? '查看 LLM 配置'
              : mapping.oldCode === 'llm-config:update'
                ? '修改 LLM 配置'
                : '测试 LLM 连接',
          group_name: 'AI 与知识',
          is_system: true,
          created_at: now,
          updated_at: now,
        })
        .onConflict('code')
        .ignore()

      const [oldPermission, newPermission] = await Promise.all([
        this.db.from('permissions').where('code', mapping.oldCode).select('id').firstOrFail(),
        this.db.from('permissions').where('code', mapping.newCode).select('id').firstOrFail(),
      ])
      const assignments = await this.db
        .from('role_permissions')
        .where('permission_id', newPermission.id)
        .select('role_id', 'created_at')

      if (assignments.length) {
        await this.db
          .table('role_permissions')
          .insert(
            assignments.map((assignment) => ({
              role_id: assignment.role_id,
              permission_id: oldPermission.id,
              created_at: assignment.created_at ?? now,
            }))
          )
          .onConflict(['role_id', 'permission_id'])
          .ignore()
      }
    }
  }
}
