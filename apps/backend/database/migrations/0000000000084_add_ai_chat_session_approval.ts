import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  async up() {
    this.schema.alterTable('ai_chat_conversations', (table) => {
      table.enum('approval_mode', ['manual', 'session_auto']).notNullable().defaultTo('manual')
      table.timestamp('session_auto_approval_granted_at').nullable()
    })
  }

  async down() {
    this.schema.alterTable('ai_chat_conversations', (table) => {
      table.dropColumn('approval_mode')
      table.dropColumn('session_auto_approval_granted_at')
    })
  }
}
