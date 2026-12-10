import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  async up() {
    await this.db.rawQuery('ALTER TABLE im_bots DROP COLUMN IF EXISTS tenant_id')
  }

  async down() {
    await this.db.rawQuery(
      'ALTER TABLE im_bots ADD COLUMN IF NOT EXISTS tenant_id VARCHAR(160) NULL'
    )
  }
}
