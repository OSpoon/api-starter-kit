import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  async up() {
    await this.db.rawQuery(`
      ALTER TABLE llm_configurations
        ADD COLUMN IF NOT EXISTS tts_api_key TEXT NULL,
        ADD COLUMN IF NOT EXISTS tts_base_url VARCHAR(500) NULL DEFAULT 'http://127.0.0.1:8001/v1',
        ADD COLUMN IF NOT EXISTS tts_model VARCHAR(160) NOT NULL DEFAULT 'Breeze-TTS-2-mlx-4bit',
        ADD COLUMN IF NOT EXISTS tts_reference_audio TEXT NULL,
        ADD COLUMN IF NOT EXISTS tts_reference_audio_extension VARCHAR(8) NULL,
        ADD COLUMN IF NOT EXISTS tts_reference_text TEXT NULL
    `)
  }

  async down() {
    await this.db.rawQuery(`
      ALTER TABLE llm_configurations
        DROP COLUMN IF EXISTS tts_api_key,
        DROP COLUMN IF EXISTS tts_base_url,
        DROP COLUMN IF EXISTS tts_model,
        DROP COLUMN IF EXISTS tts_reference_audio,
        DROP COLUMN IF EXISTS tts_reference_audio_extension,
        DROP COLUMN IF EXISTS tts_reference_text
    `)
  }
}
