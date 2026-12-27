import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  async up() {
    await this.db.rawQuery(`
      ALTER TABLE llm_configurations ADD COLUMN tts_cloning boolean NOT NULL DEFAULT false;
      UPDATE llm_configurations SET tts_cloning = true
      WHERE tts_voice IS NULL AND tts_reference_text IS NOT NULL
        AND id IN (SELECT configuration_id FROM tts_reference_audio);
    `)
  }

  async down() {
    this.schema.alterTable('llm_configurations', (table) => table.dropColumn('tts_cloning'))
  }
}
