import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  protected tableName = 'llm_configurations'

  async up() {
    this.schema.alterTable(this.tableName, (table) => {
      table.text('lightweight_api_key').nullable()
      table.string('lightweight_base_url', 500).nullable()
      table.string('lightweight_model', 255).nullable()
      table.text('rerank_api_key').nullable()
      table.string('rerank_base_url', 500).nullable()
      table.string('rerank_model', 255).nullable()
      table.integer('monthly_user_token_limit').unsigned().nullable()
      table.decimal('monthly_user_budget_usd', 12, 4).nullable()
    })
  }

  async down() {
    this.schema.alterTable(this.tableName, (table) => {
      table.dropColumn('lightweight_api_key')
      table.dropColumn('lightweight_base_url')
      table.dropColumn('lightweight_model')
      table.dropColumn('rerank_api_key')
      table.dropColumn('rerank_base_url')
      table.dropColumn('rerank_model')
      table.dropColumn('monthly_user_token_limit')
      table.dropColumn('monthly_user_budget_usd')
    })
  }
}
