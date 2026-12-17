import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  async up() {
    await this.db
      .from('ai_workflows')
      .whereNotIn('status', ['enabled', 'disabled'])
      .update({ status: 'enabled' })

    this.schema.alterTable('ai_workflows', (table) => {
      table.string('status', 20).notNullable().defaultTo('enabled').alter()
    })
  }

  async down() {
    this.schema.alterTable('ai_workflows', (table) => {
      table.string('status', 20).notNullable().defaultTo('draft').alter()
    })
  }
}
