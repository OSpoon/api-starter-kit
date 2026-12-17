import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  async up() {
    this.schema.alterTable('ai_workflows', (table) => {
      table.integer('published_version').nullable()
      table.jsonb('published_graph').nullable()
      table.timestamp('published_at', { useTz: true }).nullable()
    })

    this.schema.createTable('ai_workflow_versions', (table) => {
      table.increments('id').notNullable()
      table
        .integer('workflow_id')
        .unsigned()
        .notNullable()
        .references('id')
        .inTable('ai_workflows')
        .onDelete('CASCADE')
      table.integer('version').notNullable()
      table.jsonb('graph').notNullable()
      table.text('note').nullable()
      table
        .integer('created_by')
        .unsigned()
        .nullable()
        .references('id')
        .inTable('users')
        .onDelete('SET NULL')
      table.timestamp('created_at', { useTz: true }).notNullable()
      table.unique(['workflow_id', 'version'])
      table.index(['workflow_id', 'created_at'])
    })

    this.schema.alterTable('ai_workflow_runs', (table) => {
      table.integer('workflow_version').nullable()
      table.integer('prompt_tokens').notNullable().defaultTo(0)
      table.integer('completion_tokens').notNullable().defaultTo(0)
      table.integer('total_tokens').notNullable().defaultTo(0)
      table.integer('duration_ms').nullable()
    })

    this.defer(async (db) => {
      const workflows = await db
        .from('ai_workflows')
        .whereNull('deleted_at')
        .select('id', 'user_id', 'version', 'graph', 'updated_at')

      for (const wf of workflows) {
        const graphStr = typeof wf.graph === 'string' ? wf.graph : JSON.stringify(wf.graph ?? {})
        const publishedAt = wf.updated_at ?? new Date()
        await db.from('ai_workflows').where('id', wf.id).update({
          published_version: wf.version,
          published_graph: graphStr,
          published_at: publishedAt,
        })
        await db
          .table('ai_workflow_versions')
          .insert({
            workflow_id: wf.id,
            version: wf.version,
            graph: graphStr,
            note: '初始快照版本',
            created_by: wf.user_id,
            created_at: publishedAt,
          })
          .onConflict(['workflow_id', 'version'])
          .ignore()
      }
    })
  }

  async down() {
    this.schema.alterTable('ai_workflow_runs', (table) => {
      table.dropColumn('workflow_version')
      table.dropColumn('prompt_tokens')
      table.dropColumn('completion_tokens')
      table.dropColumn('total_tokens')
      table.dropColumn('duration_ms')
    })

    this.schema.dropTableIfExists('ai_workflow_versions')

    this.schema.alterTable('ai_workflows', (table) => {
      table.dropColumn('published_version')
      table.dropColumn('published_graph')
      table.dropColumn('published_at')
    })
  }
}
