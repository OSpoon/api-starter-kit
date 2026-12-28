import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  protected tableName = 'ai_automations'

  async up() {
    this.schema.alterTable(this.tableName, (table) => {
      table.text('encrypted_webhook_secret').nullable()
    })
  }

  async down() {
    this.schema.alterTable(this.tableName, (table) => {
      table.dropColumn('encrypted_webhook_secret')
    })
  }
}
