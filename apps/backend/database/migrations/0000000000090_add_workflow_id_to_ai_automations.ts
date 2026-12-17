import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  async up() {
    this.schema.alterTable('ai_automations', (table) => {
      table
        .integer('workflow_id')
        .unsigned()
        .nullable()
        .references('ai_workflows.id')
        .onDelete('SET NULL')
      table.index(['workflow_id'])
    })
  }

  async down() {
    this.schema.alterTable('ai_automations', (table) => {
      table.dropColumn('workflow_id')
    })
  }
}
