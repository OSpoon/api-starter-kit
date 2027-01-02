import { BaseSchema } from '@adonisjs/lucid/schema'

const RETIRED_PERMISSION_CODES = [
  'ai-workflows:read',
  'ai-workflows:manage',
  'ai-workflows:run',
  'nl2sql:read',
  'nl2sql:manage',
  'nl2sql:query',
] as const

export default class extends BaseSchema {
  async up() {
    this.defer(async (db) => {
      const hasAutomations = await db.schema.hasTable('ai_automations')
      if (hasAutomations && (await db.schema.hasColumn('ai_automations', 'workflow_id'))) {
        await db.schema.alterTable('ai_automations', (table) => {
          table.dropIndex(['workflow_id'])
          table.dropForeign(['workflow_id'])
          table.dropColumn('workflow_id')
        })
      }

      await db.schema.dropTableIfExists('ai_workflow_runs')
      await db.schema.dropTableIfExists('ai_workflow_versions')
      await db.schema.dropTableIfExists('ai_workflows')
      await db.schema.dropTableIfExists('data_sources')

      const permissions = await db
        .from('permissions')
        .whereIn('code', [...RETIRED_PERMISSION_CODES])
        .select('id')
      if (permissions.length > 0) {
        const ids = permissions.map((permission) => permission.id)
        await db.from('role_permissions').whereIn('permission_id', ids).delete()
        await db.from('permissions').whereIn('id', ids).delete()
      }
    })
  }

  async down() {
    throw new Error(
      'Irreversible migration: restore from backup/workflows-nl2sql or database backup if needed.'
    )
  }
}
