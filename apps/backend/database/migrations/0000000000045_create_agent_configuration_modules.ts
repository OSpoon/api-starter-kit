import { BaseSchema } from '@adonisjs/lucid/schema'

const permissionCatalog = [
  { code: 'agent-config:read', name: '查看 Agent 配置', groupName: 'Agent管理' },
  { code: 'agent-config:update', name: '管理 Agent 配置', groupName: 'Agent管理' },
]

export default class extends BaseSchema {
  async up() {
    this.schema.createTable('ai_agent_configurations', (table) => {
      table.integer('id').primary()
      table.jsonb('enabled_tools').notNullable().defaultTo('[]')
      table.timestamp('created_at', { useTz: true }).notNullable()
      table.timestamp('updated_at', { useTz: true }).notNullable()
    })

    this.schema.createTable('ai_agent_mcp_servers', (table) => {
      table.bigIncrements('id')
      table.string('name', 128).notNullable()
      table.string('url', 2000).notNullable()
      table.text('bearer_token').nullable()
      table.boolean('enabled').notNullable().defaultTo(false)
      table.jsonb('enabled_tools').notNullable().defaultTo('{}')
      table.timestamp('created_at', { useTz: true }).notNullable()
      table.timestamp('updated_at', { useTz: true }).notNullable()
    })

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
        })
        .onConflict('code')
        .merge({
          name: permission.name,
          group_name: permission.groupName,
          is_system: true,
          updated_at: now,
        })
    }

    const adminRole = await this.db
      .from('roles')
      .where('code', 'super-admin')
      .select('id')
      .firstOrFail()
    const permissionRows = await this.db
      .from('permissions')
      .whereIn(
        'code',
        permissionCatalog.map(({ code }) => code)
      )
      .select('id')

    await this.db
      .table('role_permissions')
      .insert(
        permissionRows.map(({ id }) => ({
          role_id: adminRole.id,
          permission_id: id,
          created_at: now,
        }))
      )
      .onConflict(['role_id', 'permission_id'])
      .ignore()
  }

  async down() {
    const permissions = await this.db
      .from('permissions')
      .whereIn('code', ['agent-config:read', 'agent-config:update'])
      .select('id')
    const permissionIds = permissions.map(({ id }) => id)
    if (permissionIds.length) {
      await this.db.from('role_permissions').whereIn('permission_id', permissionIds).delete()
      await this.db.from('permissions').whereIn('id', permissionIds).delete()
    }

    this.schema.dropTable('ai_agent_mcp_servers')
    this.schema.dropTable('ai_agent_configurations')
  }
}
