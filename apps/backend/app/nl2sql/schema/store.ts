export type SchemaSearchInput = {
  question: string
  topK: number
  tableFilter?: string[]
}

export type SchemaDocument = {
  id: string
  tableName: string
  docText: string
}

export type ColumnMetadataOverride = {
  displayName?: string | null
  comment?: string | null
}

export type TableMetadataOverride = {
  displayName?: string | null
  comment?: string | null
  columns?: Record<string, ColumnMetadataOverride>
}

export type SchemaMetadataOverrides = {
  tables: Record<string, TableMetadataOverride>
}

export type ColumnSchemaOverview = {
  columnName: string
  dataType: string
  displayName: string | null
  comment: string | null
  nativeComment: string | null
}

export type TableSchemaOverview = {
  tableName: string
  displayName: string | null
  comment: string | null
  nativeComment: string | null
  columns: ColumnSchemaOverview[]
}

/**
 * Pluggable schema retrieval.
 */
export interface SchemaStore {
  search(input: SchemaSearchInput): Promise<string[]>
  clearCache(): void
  /** Optional: list all schema docs (for Milvus sync) */
  listDocuments?(): Promise<SchemaDocument[]>
  /** Optional: list structured tables & columns for metadata export */
  listTables?(): Promise<TableSchemaOverview[]>
  /** Optional: upsert / rebuild vector index */
  sync?(): Promise<{ upserted: number }>
}
