import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  async up() {
    await this.db.rawQuery(`
 CREATE TABLE tts_reference_audio (
 configuration_id integer PRIMARY KEY REFERENCES llm_configurations(id) ON DELETE CASCADE,
 ciphertext text NOT NULL
 );
 INSERT INTO tts_reference_audio SELECT id,tts_reference_audio FROM llm_configurations WHERE tts_reference_audio IS NOT NULL;
 ALTER TABLE llm_configurations ADD COLUMN tts_voice varchar(128), DROP COLUMN tts_reference_audio;
 `)
  }
  async down() {
    await this.db.rawQuery(`
 ALTER TABLE llm_configurations ADD COLUMN tts_reference_audio text;
 UPDATE llm_configurations c SET tts_reference_audio=a.ciphertext FROM tts_reference_audio a WHERE a.configuration_id=c.id;
 ALTER TABLE llm_configurations DROP COLUMN tts_voice;
 DROP TABLE tts_reference_audio;
 `)
  }
}
