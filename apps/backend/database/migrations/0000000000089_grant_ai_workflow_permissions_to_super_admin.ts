import { BaseSchema } from '@adonisjs/lucid/schema'

const codes = ['ai-workflows:read', 'ai-workflows:manage', 'ai-workflows:run']

export default class extends BaseSchema {
  async up() {
    const now = new Date()
    const roles = await this.db.from('roles').whereIn('code', ['super-admin', 'admin']).select('id')
    if (!roles.length) return

    const permissionRows = await this.db.from('permissions').whereIn('code', codes).select('id')
    if (!permissionRows.length) return

    const inserts = roles.flatMap((role) =>
      permissionRows.map((perm) => ({
        role_id: role.id,
        permission_id: perm.id,
        created_at: now,
      }))
    )

    await this.db
      .table('role_permissions')
      .insert(inserts)
      .onConflict(['role_id', 'permission_id'])
      .ignore()
  }

  async down() {
    const roles = await this.db.from('roles').whereIn('code', ['super-admin', 'admin']).select('id')
    const permissionRows = await this.db.from('permissions').whereIn('code', codes).select('id')
    if (!roles.length || !permissionRows.length) return

    await this.db
      .from('role_permissions')
      .whereIn(
        'role_id',
        roles.map((r) => r.id)
      )
      .whereIn(
        'permission_id',
        permissionRows.map((p) => p.id)
      )
      .delete()
  }
}
