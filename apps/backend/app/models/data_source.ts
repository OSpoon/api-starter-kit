import encryption from '@adonisjs/core/services/encryption'
import { BaseModel, belongsTo, column } from '@adonisjs/lucid/orm'
import type { BelongsTo } from '@adonisjs/lucid/types/relations'
import { DateTime } from 'luxon'

import User from '#models/user'
import type { SchemaMetadataOverrides } from '#nl2sql/schema/store'
import type { DataSourceStatus, DataSourceType, Dialect } from '#nl2sql/types'

export default class DataSource extends BaseModel {
  static table = 'data_sources'

  @column({ isPrimary: true })
  declare id: number

  @column()
  declare userId: number

  @column()
  declare name: string

  @column()
  declare type: DataSourceType

  @column()
  declare dialect: Dialect

  @column()
  declare host: string | null

  @column()
  declare port: number | null

  @column()
  declare database: string | null

  @column()
  declare username: string | null

  @column({ serializeAs: null })
  declare passwordEncrypted: string | null

  @column()
  declare sslMode: string | null

  @column()
  declare businessSchema: string | null

  @column({
    prepare: (value: string[] | null) =>
      value === null || value === undefined ? null : JSON.stringify(value),
    consume: (value: unknown) => {
      if (value === null || value === undefined) return null
      if (Array.isArray(value)) return value as string[]
      if (typeof value === 'string') return JSON.parse(value) as string[]
      return value as string[]
    },
  })
  declare tableAllowlist: string[] | null

  @column()
  declare domainRules: string | null

  @column({
    serializeAs: null,
    prepare: (value: SchemaMetadataOverrides | null) =>
      value === null || value === undefined ? null : JSON.stringify(value),
    consume: (value: unknown) => {
      if (value === null || value === undefined) return null
      if (typeof value === 'string') return JSON.parse(value) as SchemaMetadataOverrides
      return value as SchemaMetadataOverrides
    },
  })
  declare schemaMetadataJson: SchemaMetadataOverrides | null

  @column()
  declare status: DataSourceStatus

  @column.dateTime()
  declare lastTestedAt: DateTime | null

  @column()
  declare lastError: string | null

  @column.dateTime({ autoCreate: true })
  declare createdAt: DateTime

  @column.dateTime({ autoCreate: true, autoUpdate: true })
  declare updatedAt: DateTime | null

  @belongsTo(() => User)
  declare user: BelongsTo<typeof User>

  setPassword(plain: string | null | undefined) {
    if (!plain) {
      this.passwordEncrypted = null
      return
    }
    this.passwordEncrypted = encryption.encrypt(plain)
  }

  getPassword(): string {
    if (!this.passwordEncrypted) return ''
    const value = encryption.decrypt(this.passwordEncrypted)
    return typeof value === 'string' ? value : ''
  }

  toDto() {
    return {
      id: this.id,
      userId: this.userId,
      name: this.name,
      type: this.type,
      dialect: this.dialect,
      host: this.host,
      port: this.port,
      database: this.database,
      username: this.username,
      hasPassword: Boolean(this.passwordEncrypted),
      sslMode: this.sslMode,
      businessSchema: this.businessSchema,
      tableAllowlist: this.tableAllowlist,
      domainRules: this.domainRules,
      status: this.status,
      lastTestedAt: this.lastTestedAt?.toISO() ?? null,
      lastError: this.lastError,
      createdAt: this.createdAt?.toISO() ?? null,
      updatedAt: this.updatedAt?.toISO() ?? null,
    }
  }
}
