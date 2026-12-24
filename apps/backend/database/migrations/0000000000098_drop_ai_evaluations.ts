import { BaseSchema } from '@adonisjs/lucid/schema'

const EVALUATION_PERMISSIONS = [
  'ai-evaluations:read',
  'ai-evaluations:manage',
  'ai-evaluations:run',
]

export default class extends BaseSchema {
  async up() {
    this.schema.dropTableIfExists('ai_evaluation_runs')
    this.schema.dropTableIfExists('ai_evaluation_cases')
    this.defer(async (db) => {
      const rows = await db.from('permissions').whereIn('code', EVALUATION_PERMISSIONS).select('id')
      const ids = rows.map((row) => row.id as number)
      if (ids.length > 0) {
        await db.from('role_permissions').whereIn('permission_id', ids).delete()
        await db.from('permissions').whereIn('id', ids).delete()
      }
    })
  }

  async down() {
    // Evaluation management tables and permissions were retired.
  }
}
