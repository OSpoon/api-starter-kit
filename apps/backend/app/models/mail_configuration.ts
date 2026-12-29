import { BaseModel, column } from '@adonisjs/lucid/orm'
import { DateTime } from 'luxon'

export default class MailConfiguration extends BaseModel {
  static table = 'mail_configurations'

  @column({ isPrimary: true })
  declare id: number

  @column()
  declare enabled: boolean

  @column()
  declare host: string | null

  @column()
  declare port: number

  @column()
  declare secure: boolean

  @column()
  declare username: string | null

  @column({ serializeAs: null })
  declare encryptedPassword: string | null

  @column()
  declare fromAddress: string | null

  @column()
  declare fromName: string | null

  @column.dateTime({ autoCreate: true })
  declare createdAt: DateTime

  @column.dateTime({ autoCreate: true, autoUpdate: true })
  declare updatedAt: DateTime
}
