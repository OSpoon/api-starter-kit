import { BaseSchema } from '@adonisjs/lucid/schema'

const permissions = [
  { code: 'media:upload', name: '上传媒体图片', groupName: '媒体管理' },
  { code: 'markdown-editor:read', name: '查看 Markdown 编辑器示例', groupName: '开发工具' },
] as const

const codes = permissions.map(({ code }) => code)

export default class extends BaseSchema {
  async up() {
    const records = await this.db.from('permissions').whereIn('code', codes).select('id')
    if (!records.length) return

    const ids = records.map(({ id }) => id)
    await this.db.from('role_permissions').whereIn('permission_id', ids).delete()
    await this.db.from('permissions').whereIn('id', ids).delete()
  }

  async down() {
    const now = new Date()
    for (const permission of permissions) {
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
        .ignore()
    }

    const [role] = await this.db.from('roles').where('code', 'admin').select('id')
    if (!role) return

    const records = await this.db.from('permissions').whereIn('code', codes).select('id')
    await this.db
      .table('role_permissions')
      .insert(records.map(({ id }) => ({ role_id: role.id, permission_id: id, created_at: now })))
      .onConflict(['role_id', 'permission_id'])
      .ignore()
  }
}
