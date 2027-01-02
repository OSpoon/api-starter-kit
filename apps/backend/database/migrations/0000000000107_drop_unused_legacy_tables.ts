import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  async up() {
    this.schema.dropTableIfExists('wecom_message_templates')
    this.schema.dropTableIfExists('ai_agent_pending_queries')
  }

  async down() {
    throw new Error('Irreversible migration: restore from database backup if needed.')
  }
}
