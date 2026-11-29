import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  async up() {
    await this.db.rawQuery(`
      ALTER TABLE llm_configurations
      ALTER COLUMN chat_context_window TYPE BIGINT,
      ALTER COLUMN chat_max_tokens TYPE BIGINT
    `)
  }

  async down() {
    await this.db.rawQuery(`
      ALTER TABLE llm_configurations
      ALTER COLUMN chat_context_window TYPE INTEGER,
      ALTER COLUMN chat_max_tokens TYPE INTEGER
    `)
  }
}
