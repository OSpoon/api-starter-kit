import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  async up() {
    await this.db.from('ai_workflows').whereLike('code', 'test-wf-%').delete()
  }

  async down() {
    // Cleanup migration is irreversible for ephemeral test rows
  }
}
