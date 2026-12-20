import {
  apiRequest,
  apiRequestCredentials,
  apiRequestHeaders,
  apiUrl,
} from '@api-starter-kit/api-client/api'

export type Nl2SqlDialect = 'postgres' | 'mysql'

export interface Nl2SqlDataSource {
  id: number
  userId: number
  name: string
  type: 'external' | 'hosted'
  dialect: Nl2SqlDialect
  host: string | null
  port: number | null
  database: string | null
  username: string | null
  hasPassword: boolean
  sslMode: string | null
  businessSchema: string | null
  tableAllowlist: string[] | null
  domainRules: string | null
  status: 'active' | 'disabled' | 'error'
  lastTestedAt: string | null
  lastError: string | null
  createdAt: string | null
  updatedAt: string | null
}

export interface CreateNl2SqlDataSourceInput {
  name: string
  dialect: Nl2SqlDialect
  host: string
  port: number
  database: string
  username: string
  password: string
  sslMode?: string
  businessSchema?: string
  tableAllowlist?: string[]
  domainRules?: string
}

export interface UpdateNl2SqlDataSourceInput {
  name?: string
  dialect?: Nl2SqlDialect
  host?: string
  port?: number
  database?: string
  username?: string
  password?: string
  sslMode?: string | null
  businessSchema?: string | null
  tableAllowlist?: string[] | null
  domainRules?: string | null
  status?: 'active' | 'disabled'
}

export interface SchemaTableOverview {
  tableName: string
  displayName: string | null
  comment: string | null
  nativeComment: string | null
  columns: Array<{
    columnName: string
    dataType: string
    displayName: string | null
    comment: string | null
    nativeComment: string | null
  }>
}

const BASE = '/api/v1/system/nl2sql/data-sources'

export async function listNl2SqlDataSources(token: string | null): Promise<Nl2SqlDataSource[]> {
  const response = await apiRequest<{ data: Nl2SqlDataSource[] }>(BASE, { token })
  return response.data
}

export async function createNl2SqlDataSource(
  token: string | null,
  payload: CreateNl2SqlDataSourceInput
): Promise<Nl2SqlDataSource> {
  const response = await apiRequest<{ data: Nl2SqlDataSource }>(BASE, {
    method: 'POST',
    token,
    body: JSON.stringify(payload),
  })
  return response.data
}

export async function updateNl2SqlDataSource(
  token: string | null,
  id: number,
  payload: UpdateNl2SqlDataSourceInput
): Promise<Nl2SqlDataSource> {
  const response = await apiRequest<{ data: Nl2SqlDataSource }>(`${BASE}/${id}`, {
    method: 'PUT',
    token,
    body: JSON.stringify(payload),
  })
  return response.data
}

export async function deleteNl2SqlDataSource(token: string | null, id: number): Promise<void> {
  await apiRequest<{ data: { deleted: boolean } }>(`${BASE}/${id}`, {
    method: 'DELETE',
    token,
  })
}

export async function testNl2SqlDataSource(
  token: string | null,
  id: number
): Promise<{ ok: boolean; tableCount?: number; error?: string; dataSource: Nl2SqlDataSource }> {
  const response = await apiRequest<{
    data: { ok: boolean; tableCount?: number; error?: string; dataSource: Nl2SqlDataSource }
  }>(`${BASE}/${id}/test`, {
    method: 'POST',
    token,
  })
  return response.data
}

export async function refreshNl2SqlDataSourceSchema(
  token: string | null,
  id: number
): Promise<{ tableCount: number; tables: SchemaTableOverview[] }> {
  const response = await apiRequest<{
    data: { tableCount: number; tables: SchemaTableOverview[] }
  }>(`${BASE}/${id}/refresh-schema`, {
    method: 'POST',
    token,
  })
  return response.data
}

export async function downloadNl2SqlDataSourceMetadata(
  token: string | null,
  id: number,
  name: string
): Promise<void> {
  const path = `${BASE}/${id}/metadata/export`
  const headers = apiRequestHeaders(path)
  if (token) headers.set('Authorization', `Bearer ${token}`)

  const res = await fetch(apiUrl(path), {
    method: 'GET',
    headers,
    credentials: apiRequestCredentials(path),
  })
  if (!res.ok) {
    let message = `导出失败 (${res.status})`
    try {
      const data = (await res.json()) as { message?: string; error?: string }
      message = data.message || data.error || message
    } catch {
      // ignore non-json error body
    }
    throw new Error(message)
  }

  const blob = await res.blob()
  const safeName = name.replace(/[^\w\u4e00-\u9fa5-]+/g, '_') || `datasource_${id}`
  const objectUrl = URL.createObjectURL(blob)
  try {
    const link = document.createElement('a')
    link.href = objectUrl
    link.download = `${safeName}-表结构说明.xlsx`
    document.body.appendChild(link)
    link.click()
    link.remove()
  } finally {
    URL.revokeObjectURL(objectUrl)
  }
}

export async function importNl2SqlDataSourceMetadata(
  token: string | null,
  id: number,
  file: File
): Promise<{ updatedTables: number; updatedColumns: number }> {
  const form = new FormData()
  form.append('file', file)
  const response = await apiRequest<{
    data: { updatedTables: number; updatedColumns: number }
  }>(`${BASE}/${id}/metadata/import`, {
    method: 'POST',
    token,
    body: form,
  })
  return response.data
}
