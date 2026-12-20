export type Dialect = 'postgres' | 'mysql'
export type DataSourceType = 'external' | 'hosted'
export type DataSourceStatus = 'active' | 'disabled' | 'error'

export type ConnectionConfig = {
  host: string
  port: number
  database: string
  username: string
  password: string
  sslMode?: string | null
  businessSchema: string
}
