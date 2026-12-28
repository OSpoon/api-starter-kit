import { BaseModel, belongsTo, column } from '@adonisjs/lucid/orm'
import type { BelongsTo } from '@adonisjs/lucid/types/relations'
import { DateTime } from 'luxon'

import User from '#models/user'

export type AiUserMemoryCategory = 'preference' | 'context' | 'glossary'

export default class AiUserMemory extends BaseModel {
  static table = 'ai_user_memories'

  @column({ isPrimary: true })
  declare id: number

  @column()
  declare userId: number

  @column()
  declare category: AiUserMemoryCategory

  @column()
  declare content: string

  @column()
  declare enabled: boolean

  @column.dateTime({ autoCreate: true })
  declare createdAt: DateTime

  @column.dateTime({ autoCreate: true, autoUpdate: true })
  declare updatedAt: DateTime

  @belongsTo(() => User)
  declare user: BelongsTo<typeof User>
}
