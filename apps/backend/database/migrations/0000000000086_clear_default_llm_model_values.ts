import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  async up() {
    await this.db.rawQuery(`
      UPDATE llm_configurations
      SET chat_model = '',
          asr_model = '',
          tts_base_url = NULL,
          tts_model = '',
          embedding_model = NULL
      WHERE id = 1
        AND chat_model IN ('gpt-4o-mini', 'Qwen3.5-4B-MLX-4bit')
        AND asr_model = 'Qwen3-ASR-0.6B-4bit'
        AND tts_base_url = 'http://127.0.0.1:8001/v1'
        AND tts_model = 'Breeze-TTS-2-mlx-4bit'
        AND (embedding_model IS NULL OR embedding_model = 'Qwen3-Embedding-0.6B-4bit-DWQ')
        AND chat_base_url IS NULL
        AND asr_base_url IS NULL
        AND embedding_base_url IS NULL
        AND chat_api_key IS NULL
        AND asr_api_key IS NULL
        AND tts_api_key IS NULL
        AND embedding_api_key IS NULL
        AND tts_reference_audio IS NULL
        AND tts_reference_text IS NULL
        AND chat_context_window = 128000
        AND chat_max_tokens = 16384
        AND chat_reasoning_level = 'medium'
        AND updated_at <= created_at + INTERVAL '1 second'
    `)
  }

  async down() {
    await this.db.rawQuery(`
      UPDATE llm_configurations
      SET chat_model = 'gpt-4o-mini',
          asr_model = 'Qwen3-ASR-0.6B-4bit',
          tts_base_url = 'http://127.0.0.1:8001/v1',
          tts_model = 'Breeze-TTS-2-mlx-4bit',
          embedding_model = 'Qwen3-Embedding-0.6B-4bit-DWQ'
      WHERE id = 1
        AND chat_model = ''
        AND asr_model = ''
        AND tts_base_url IS NULL
        AND tts_model = ''
        AND embedding_model IS NULL
        AND chat_base_url IS NULL
        AND asr_base_url IS NULL
        AND embedding_base_url IS NULL
        AND chat_api_key IS NULL
        AND asr_api_key IS NULL
        AND tts_api_key IS NULL
        AND embedding_api_key IS NULL
        AND tts_reference_audio IS NULL
        AND tts_reference_text IS NULL
        AND chat_context_window = 128000
        AND chat_max_tokens = 16384
        AND chat_reasoning_level = 'medium'
        AND updated_at <= created_at + INTERVAL '1 second'
    `)
  }
}
