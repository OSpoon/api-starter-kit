import { BaseSchema } from '@adonisjs/lucid/schema'

const GUEST_ROLE_CODE = 'channel-guest'
const GUEST_EMAIL = 'channel-guest@internal.invalid'

export default class extends BaseSchema {
  async up() {
    this.defer(async (db) => {
      const guestUser = await db.from('users').where('email', GUEST_EMAIL).select('id').first()
      if (guestUser) {
        const userId = guestUser.id as number
        await db.from('user_roles').where('user_id', userId).delete()
        if (await db.schema.hasTable('channel_conversations')) {
          await db.from('channel_conversations').where('user_id', userId).delete()
        }
        if (await db.schema.hasTable('ai_chat_conversations')) {
          await db.from('ai_chat_conversations').where('user_id', userId).delete()
        }
        if (await db.schema.hasTable('auth_access_tokens')) {
          await db.from('auth_access_tokens').where('tokenable_id', userId).delete()
        }
        await db.from('users').where('id', userId).delete()
      }

      const guestRole = await db.from('roles').where('code', GUEST_ROLE_CODE).select('id').first()
      if (guestRole) {
        const roleId = guestRole.id as number
        await db.from('user_roles').where('role_id', roleId).delete()
        await db.from('role_permissions').where('role_id', roleId).delete()
        if (await db.schema.hasTable('knowledge_document_roles')) {
          await db.from('knowledge_document_roles').where('role_id', roleId).delete()
        }
        await db.from('roles').where('id', roleId).delete()
      }
    })
  }

  async down() {
    throw new Error('Irreversible migration: IM group-chat visitor mode has been retired.')
  }
}
