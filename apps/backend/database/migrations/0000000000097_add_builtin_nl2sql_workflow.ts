import { BaseSchema } from '@adonisjs/lucid/schema'

import { NL2SQL_WORKFLOW_CODE, nl2sqlWorkflowGraph } from '#nl2sql/query/builtin_workflow'

export default class extends BaseSchema {
  async up() {
    this.schema.alterTable('ai_workflows', (table) => {
      table.boolean('is_builtin').notNullable().defaultTo(false)
      // System workflows have no user owner and survive user deletion.
      table.integer('user_id').unsigned().nullable().alter()
    })
    this.defer(async (db) => {
      const now = new Date()
      const graph = JSON.stringify(nl2sqlWorkflowGraph)
      const [workflow] = await db
        .table('ai_workflows')
        .insert({
          code: NL2SQL_WORKFLOW_CODE,
          name: '外部数据问数（NL2SQL）',
          description:
            '内置只读问数流程：选库、表结构检索、SQL 生成、受控查询与有界修复。可编辑发布，不可删除。',
          is_builtin: true,
          user_id: null,
          status: 'enabled',
          version: 4,
          graph,
          published_graph: graph,
          published_version: 4,
          published_at: now,
          created_at: now,
          updated_at: now,
        })
        .returning('id')
      await db.table('ai_workflow_versions').insert({
        workflow_id: workflow.id,
        version: 4,
        graph,
        note: '内置问数流程 v4',
        created_by: null,
        created_at: now,
      })
    })
  }

  async down() {
    this.defer(async (db) => {
      await db
        .from('ai_workflows')
        .where('code', NL2SQL_WORKFLOW_CODE)
        .where('is_builtin', true)
        .delete()
    })
    this.schema.alterTable('ai_workflows', (table) => {
      table.dropColumn('is_builtin')
    })
  }
}
