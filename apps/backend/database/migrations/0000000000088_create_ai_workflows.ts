import { BaseSchema } from '@adonisjs/lucid/schema'

const permissionCatalog = [
  { code: 'ai-workflows:read', name: '查看可视化工作流', groupName: 'Agent管理' },
  { code: 'ai-workflows:manage', name: '管理可视化工作流', groupName: 'Agent管理' },
  { code: 'ai-workflows:run', name: '运行可视化工作流', groupName: 'Agent管理' },
]

const codes = ['ai-workflows:read', 'ai-workflows:manage', 'ai-workflows:run']

export default class extends BaseSchema {
  async up() {
    this.schema.createTable('ai_workflows', (table) => {
      table.increments('id')
      table.integer('user_id').unsigned().notNullable().references('users.id').onDelete('CASCADE')
      table.string('code', 80).notNullable().unique()
      table.string('name', 120).notNullable()
      table.text('description').nullable()
      table.string('status', 20).notNullable().defaultTo('draft')
      table.integer('version').unsigned().notNullable().defaultTo(1)
      table.jsonb('graph').notNullable().defaultTo('{"nodes":[],"edges":[]}')
      table.timestamp('created_at', { useTz: true }).notNullable()
      table.timestamp('updated_at', { useTz: true }).notNullable()
      table.timestamp('deleted_at', { useTz: true }).nullable()
      table.index(['status', 'deleted_at'])
      table.index(['user_id', 'updated_at'])
    })

    this.schema.createTable('ai_workflow_runs', (table) => {
      table.increments('id')
      table
        .integer('workflow_id')
        .unsigned()
        .nullable()
        .references('ai_workflows.id')
        .onDelete('SET NULL')
      table.integer('user_id').unsigned().notNullable().references('users.id').onDelete('CASCADE')
      table.string('workflow_name', 120).notNullable()
      table.string('status', 24).notNullable().defaultTo('running')
      table.string('current_node_id', 120).nullable()
      table.jsonb('input').notNullable().defaultTo('{}')
      table.jsonb('state').notNullable().defaultTo('{}')
      table.jsonb('trace').notNullable().defaultTo('[]')
      table.text('output').nullable()
      table.text('error').nullable()
      table.timestamp('started_at', { useTz: true }).notNullable()
      table.timestamp('completed_at', { useTz: true }).nullable()
      table.timestamp('created_at', { useTz: true }).notNullable()
      table.timestamp('updated_at', { useTz: true }).notNullable()
      table.index(['workflow_id', 'created_at'])
      table.index(['user_id', 'status'])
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

    const [role] = await this.db.from('roles').where('code', 'admin').select('id')
    if (!role) return

    const permissionRows = await this.db.from('permissions').whereIn('code', codes).select('id')
    await this.db
      .table('role_permissions')
      .insert(
        permissionRows.map(({ id }) => ({
          role_id: role.id,
          permission_id: id,
          created_at: now,
        }))
      )
      .onConflict(['role_id', 'permission_id'])
      .ignore()
  }

  async down() {
    this.schema.dropTableIfExists('ai_workflow_runs')
    this.schema.dropTableIfExists('ai_workflows')

    const permissions = await this.db.from('permissions').whereIn('code', codes).select('id')
    if (permissions.length) {
      await this.db
        .from('role_permissions')
        .whereIn(
          'permission_id',
          permissions.map(({ id }) => id)
        )
        .delete()
      await this.db
        .from('permissions')
        .whereIn(
          'id',
          permissions.map(({ id }) => id)
        )
        .delete()
    }
  }
}
