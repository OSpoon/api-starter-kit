import { BaseModel, column } from '@adonisjs/lucid/orm'
import { DateTime } from 'luxon'

export default class MailTemplate extends BaseModel {
  static table = 'mail_templates'

  @column({ isPrimary: true })
  declare id: number

  @column()
  declare code: string

  @column()
  declare name: string

  @column()
  declare description: string | null

  @column()
  declare subject: string

  @column()
  declare bodyMarkdown: string

  @column({
    prepare: (value: string[] | null | undefined) => JSON.stringify(value ?? []),
    consume: (value: unknown) => {
      if (Array.isArray(value)) return value.map(String)
      if (typeof value === 'string') {
        try {
          const parsed = JSON.parse(value)
          return Array.isArray(parsed) ? parsed.map(String) : []
        } catch {
          return []
        }
      }
      return []
    },
  })
  declare variables: string[]

  @column()
  declare isSystem: boolean

  @column.dateTime({ autoCreate: true })
  declare createdAt: DateTime

  @column.dateTime({ autoCreate: true, autoUpdate: true })
  declare updatedAt: DateTime
}
