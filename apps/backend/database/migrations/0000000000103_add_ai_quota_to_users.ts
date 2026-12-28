import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  protected tableName = 'users'

  async up() {
    this.schema.alterTable(this.tableName, (table) => {
      table.integer('monthly_ai_token_limit').unsigned().nullable()
      table.decimal('monthly_ai_budget_usd', 12, 4).nullable()
    })
  }

  async down() {
    this.schema.alterTable(this.tableName, (table) => {
      table.dropColumn('monthly_ai_token_limit')
      table.dropColumn('monthly_ai_budget_usd')
    })
  }
}
