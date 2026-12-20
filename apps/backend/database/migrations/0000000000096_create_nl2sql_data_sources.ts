import { BaseSchema } from '@adonisjs/lucid/schema'

const NL2SQL_PERMISSIONS = [
  { code: 'nl2sql:read', name: '查看外部数据源', group_name: 'Agent管理' },
  { code: 'nl2sql:manage', name: '管理外部数据源', group_name: 'Agent管理' },
  { code: 'nl2sql:query', name: 'AI 外部数据问数', group_name: 'Agent管理' },
] as const

export default class extends BaseSchema {
  protected tableName = 'data_sources'

  async up() {
    this.schema.createTable(this.tableName, (table) => {
      table.increments('id').primary()
      table
        .integer('user_id')
        .unsigned()
        .notNullable()
        .references('id')
        .inTable('users')
        .onDelete('CASCADE')
      table.string('name', 120).notNullable()
      table.string('type', 20).notNullable().defaultTo('external')
      table.string('dialect', 20).notNullable().defaultTo('postgres')
      table.string('host', 255).nullable()
      table.integer('port').nullable()
      table.string('database', 255).nullable()
      table.string('username', 255).nullable()
      table.text('password_encrypted').nullable()
      table.string('ssl_mode', 32).nullable()
      table.string('business_schema', 120).nullable()
      table.jsonb('table_allowlist').nullable()
      table.text('domain_rules').nullable()
      table.jsonb('schema_metadata_json').nullable()
      table.string('status', 20).notNullable().defaultTo('active')
      table.timestamp('last_tested_at').nullable()
      table.text('last_error').nullable()
      table.timestamp('created_at').notNullable()
      table.timestamp('updated_at').nullable()

      table.index(['user_id'], 'data_sources_user_id_idx')
      table.unique(['user_id', 'name'], 'data_sources_user_id_name_unique')
    })

    this.defer(async (db) => {
      const now = new Date()
      for (const permission of NL2SQL_PERMISSIONS) {
        const existing = await db.from('permissions').where('code', permission.code).first()
        if (!existing) {
          await db.table('permissions').insert({
            code: permission.code,
            name: permission.name,
            group_name: permission.group_name,
            is_system: true,
            created_at: now,
            updated_at: now,
          })
        }
      }

      const roles = await db.from('roles').whereIn('code', ['super-admin', 'admin']).select('id')
      const permissions = await db
        .from('permissions')
        .whereIn(
          'code',
          NL2SQL_PERMISSIONS.map((p) => p.code)
        )
        .select('id')

      for (const role of roles) {
        for (const permission of permissions) {
          const exists = await db
            .from('role_permissions')
            .where('role_id', role.id)
            .where('permission_id', permission.id)
            .first()
          if (!exists) {
            await db.table('role_permissions').insert({
              role_id: role.id,
              permission_id: permission.id,
              created_at: now,
            })
          }
        }
      }
    })
  }

  async down() {
    this.defer(async (db) => {
      const codes = NL2SQL_PERMISSIONS.map((p) => p.code)
      const permissions = await db.from('permissions').whereIn('code', codes).select('id')
      const ids = permissions.map((p) => p.id)
      if (ids.length > 0) {
        await db.from('role_permissions').whereIn('permission_id', ids).delete()
        await db.from('permissions').whereIn('id', ids).delete()
      }
    })
    this.schema.dropTable(this.tableName)
  }
}
