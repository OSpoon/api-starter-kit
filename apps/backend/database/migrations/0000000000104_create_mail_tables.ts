import { BaseSchema } from '@adonisjs/lucid/schema'

const SYSTEM_TEMPLATES = [
  {
    code: 'password_reset',
    name: '重置密码',
    description: '用户点击「忘记密码」时发送的重置链接邮件。',
    subject: '【{{appName}}】重置您的登录密码',
    body_markdown: `您好，{{userName}}：

我们收到了您在 **{{appName}}** 重置登录密码的请求。请点击下方链接完成密码重置（**{{expiresMinutes}} 分钟**内有效）：

[重置登录密码]({{actionUrl}})

如果这不是您本人的操作，请忽略此邮件，您的账户密码不会被修改。`,
    variables: ['appName', 'userName', 'actionUrl', 'expiresMinutes'],
    is_system: true,
  },
  {
    code: 'email_verification',
    name: '邮箱验证',
    description: '用户在个人资料页验证邮箱地址时发送的确认链接邮件。',
    subject: '【{{appName}}】请验证您的邮箱地址',
    body_markdown: `您好，{{userName}}：

请点击下方链接验证您在 **{{appName}}** 绑定的邮箱地址（**{{expiresMinutes}} 分钟**内有效）：

[验证邮箱地址]({{actionUrl}})

如果这不是您本人的操作，请忽略此邮件。`,
    variables: ['appName', 'userName', 'actionUrl', 'expiresMinutes'],
    is_system: true,
  },
]

const MAIL_PERMISSIONS = [
  { code: 'mail-config:read', name: '查看邮件配置', group_name: '系统管理' },
  { code: 'mail-config:update', name: '管理邮件配置与模板', group_name: '系统管理' },
]

export default class extends BaseSchema {
  async up() {
    this.schema.createTable('mail_configurations', (table) => {
      table.increments('id').notNullable()
      table.boolean('enabled').notNullable().defaultTo(false)
      table.string('host', 255).nullable()
      table.integer('port').unsigned().notNullable().defaultTo(465)
      table.boolean('secure').notNullable().defaultTo(true)
      table.string('username', 255).nullable()
      table.text('encrypted_password').nullable()
      table.string('from_address', 254).nullable()
      table.string('from_name', 120).nullable()
      table.timestamp('created_at', { useTz: true }).notNullable()
      table.timestamp('updated_at', { useTz: true }).notNullable()
    })

    this.schema.createTable('mail_templates', (table) => {
      table.increments('id').notNullable()
      table.string('code', 64).notNullable().unique()
      table.string('name', 120).notNullable()
      table.string('description', 500).nullable()
      table.string('subject', 255).notNullable()
      table.text('body_markdown').notNullable()
      table.jsonb('variables').notNullable().defaultTo('[]')
      table.boolean('is_system').notNullable().defaultTo(false)
      table.timestamp('created_at', { useTz: true }).notNullable()
      table.timestamp('updated_at', { useTz: true }).notNullable()
    })

    this.defer(async (db) => {
      const now = new Date()
      await db
        .table('mail_configurations')
        .insert({
          id: 1,
          enabled: false,
          port: 465,
          secure: true,
          created_at: now,
          updated_at: now,
        })
        .onConflict('id')
        .ignore()

      for (const tpl of SYSTEM_TEMPLATES) {
        await db
          .table('mail_templates')
          .insert({
            code: tpl.code,
            name: tpl.name,
            description: tpl.description,
            subject: tpl.subject,
            body_markdown: tpl.body_markdown,
            variables: JSON.stringify(tpl.variables),
            is_system: tpl.is_system,
            created_at: now,
            updated_at: now,
          })
          .onConflict('code')
          .ignore()
      }

      for (const perm of MAIL_PERMISSIONS) {
        await db
          .table('permissions')
          .insert({
            code: perm.code,
            name: perm.name,
            group_name: perm.group_name,
            is_system: true,
            created_at: now,
            updated_at: now,
          })
          .onConflict('code')
          .ignore()
      }

      const roles = await db.from('roles').whereIn('code', ['super-admin', 'admin']).select('id')
      const perms = await db
        .from('permissions')
        .whereIn(
          'code',
          MAIL_PERMISSIONS.map((p) => p.code)
        )
        .select('id')

      for (const role of roles) {
        for (const perm of perms) {
          await db
            .table('role_permissions')
            .insert({
              role_id: role.id,
              permission_id: perm.id,
              created_at: now,
            })
            .onConflict(['role_id', 'permission_id'])
            .ignore()
        }
      }
    })
  }

  async down() {
    this.defer(async (db) => {
      const perms = await db
        .from('permissions')
        .whereIn(
          'code',
          MAIL_PERMISSIONS.map((p) => p.code)
        )
        .select('id')
      const permIds = perms.map((p) => p.id)
      if (permIds.length) {
        await db.from('role_permissions').whereIn('permission_id', permIds).delete()
        await db.from('permissions').whereIn('id', permIds).delete()
      }
    })
    this.schema.dropTable('mail_templates')
    this.schema.dropTable('mail_configurations')
  }
}
