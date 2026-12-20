import { readFile } from 'node:fs/promises'

import type { HttpContext } from '@adonisjs/core/http'
import { ApiOperation, ApiResponse, ApiSecurity, ApiTags } from '@foadonis/openapi/decorators'
import { DateTime } from 'luxon'

import DataSource from '#models/data_source'
import {
  connectionFromDataSource,
  invalidateRuntime,
  refreshSchemaCache,
} from '#nl2sql/datasource/runtime'
import {
  exportDataSourceMetadataWorkbook,
  importDataSourceMetadataFile,
} from '#nl2sql/schema/metadata_io'
import {
  assertExternalDatabaseTarget,
  getOrCreateExecutor,
  invalidateExecutor,
  PrimaryDatabaseBlockedError,
} from '#nl2sql/sql/execute'
import { recordAuditEvent } from '#services/audit_log'
import {
  createExternalDataSourceValidator,
  updateDataSourceValidator,
} from '#validators/data_source'

async function probeAndPersistConnection(ds: DataSource) {
  if (process.env.NODE_ENV === 'test') return
  invalidateRuntime(ds.id)
  const connection = connectionFromDataSource(ds)
  const executorKey = `save-test:${ds.id}:${Date.now()}`
  const executor = getOrCreateExecutor(executorKey, ds.dialect, connection)
  try {
    const result = await executor.testConnection()
    ds.lastTestedAt = DateTime.utc()
    if (result.ok) {
      ds.status = 'active'
      ds.lastError = null
    } else {
      ds.status = 'error'
      ds.lastError = result.error
    }
    await ds.save()
  } catch (error) {
    ds.lastTestedAt = DateTime.utc()
    ds.status = 'error'
    ds.lastError = error instanceof Error ? error.message : String(error)
    await ds.save()
  } finally {
    invalidateExecutor(executorKey)
  }
}

@ApiTags('外部数据源 (NL2SQL)')
@ApiSecurity('bearerAuth')
export default class DataSourcesController {
  @ApiOperation({ summary: '列出外部数据源' })
  @ApiResponse({ status: 200, description: '返回外部数据源列表' })
  async index() {
    const rows = await DataSource.query().orderBy('id', 'desc')
    return { data: rows.map((row) => row.toDto()) }
  }

  @ApiOperation({
    summary: '创建外部只读数据源',
    description: '仅支持外部 PostgreSQL / MySQL 只读数据源，禁止指向主应用业务库。',
  })
  @ApiResponse({ status: 201, description: '创建成功' })
  @ApiResponse({ status: 409, description: '名称冲突' })
  @ApiResponse({ status: 422, description: '参数校验失败或禁止连接主应用业务库' })
  async store(ctx: HttpContext) {
    const { auth, request, response } = ctx
    const user = auth.getUserOrFail()
    const payload = await request.validateUsing(createExternalDataSourceValidator)

    try {
      assertExternalDatabaseTarget(payload.dialect, payload.host, payload.port, payload.database)
    } catch (error) {
      if (error instanceof PrimaryDatabaseBlockedError) {
        return response.unprocessableEntity({ message: error.message })
      }
      throw error
    }

    const existing = await DataSource.query()
      .where('user_id', user.id)
      .where('name', payload.name)
      .first()
    if (existing) {
      return response.conflict({ message: '同名数据源已存在' })
    }

    const ds = new DataSource()
    ds.fill({
      userId: user.id,
      name: payload.name,
      type: 'external',
      dialect: payload.dialect,
      host: payload.host,
      port: payload.port,
      database: payload.database,
      username: payload.username,
      sslMode: payload.sslMode ?? null,
      businessSchema:
        payload.businessSchema || (payload.dialect === 'mysql' ? payload.database : 'public'),
      tableAllowlist: payload.tableAllowlist ?? null,
      domainRules: payload.domainRules ?? null,
      status: 'active',
      lastTestedAt: null,
      lastError: null,
    })
    ds.setPassword(payload.password)
    await ds.save()
    await probeAndPersistConnection(ds)

    await recordAuditEvent(ctx, {
      actorUserId: user.id,
      action: 'nl2sql_data_source.created',
      targetType: 'nl2sql_data_source',
      targetId: ds.id,
      metadata: { name: ds.name, dialect: ds.dialect, database: ds.database },
    })

    return response.created({ data: ds.toDto() })
  }

  @ApiOperation({ summary: '更新外部只读数据源' })
  @ApiResponse({ status: 200, description: '更新成功' })
  @ApiResponse({ status: 404, description: '数据源不存在' })
  @ApiResponse({ status: 422, description: '参数校验失败或禁止连接主应用业务库' })
  async update(ctx: HttpContext) {
    const { auth, params, request, response } = ctx
    const ds = await DataSource.find(params.id)
    if (!ds) {
      return response.notFound({ message: '数据源不存在' })
    }

    const payload = await request.validateUsing(updateDataSourceValidator)
    const nextDialect = payload.dialect ?? ds.dialect
    const nextHost = payload.host ?? ds.host ?? ''
    const nextPort = payload.port ?? ds.port ?? 5432
    const nextDatabase = payload.database ?? ds.database ?? ''

    try {
      assertExternalDatabaseTarget(nextDialect, nextHost, nextPort, nextDatabase)
    } catch (error) {
      if (error instanceof PrimaryDatabaseBlockedError) {
        return response.unprocessableEntity({ message: error.message })
      }
      throw error
    }

    if (payload.name !== undefined) ds.name = payload.name
    if (payload.dialect !== undefined) ds.dialect = payload.dialect
    if (payload.host !== undefined) ds.host = payload.host
    if (payload.port !== undefined) ds.port = payload.port
    if (payload.database !== undefined) ds.database = payload.database
    if (payload.username !== undefined) ds.username = payload.username
    if (payload.password !== undefined && payload.password !== '') {
      ds.setPassword(payload.password)
    }
    if (payload.sslMode !== undefined) ds.sslMode = payload.sslMode
    if (payload.businessSchema !== undefined) ds.businessSchema = payload.businessSchema
    if (payload.tableAllowlist !== undefined) ds.tableAllowlist = payload.tableAllowlist
    if (payload.domainRules !== undefined) ds.domainRules = payload.domainRules
    if (payload.status !== undefined) {
      ds.status = payload.status
      if (payload.status === 'active') {
        ds.lastError = null
      }
    }

    const connectionChanged =
      payload.dialect !== undefined ||
      payload.host !== undefined ||
      payload.port !== undefined ||
      payload.database !== undefined ||
      payload.username !== undefined ||
      (payload.password !== undefined && payload.password !== '') ||
      payload.sslMode !== undefined ||
      payload.businessSchema !== undefined

    await ds.save()
    invalidateRuntime(ds.id)
    if (ds.status !== 'disabled' && (connectionChanged || payload.status === 'active')) {
      await probeAndPersistConnection(ds)
    }

    await recordAuditEvent(ctx, {
      actorUserId: auth.user?.id ?? null,
      action: 'nl2sql_data_source.updated',
      targetType: 'nl2sql_data_source',
      targetId: ds.id,
      metadata: {
        name: ds.name,
        dialect: ds.dialect,
        database: ds.database,
        status: ds.status,
      },
    })

    return { data: ds.toDto() }
  }

  @ApiOperation({ summary: '删除外部只读数据源' })
  @ApiResponse({ status: 200, description: '删除成功' })
  @ApiResponse({ status: 404, description: '数据源不存在' })
  async destroy(ctx: HttpContext) {
    const { auth, params, response } = ctx
    const ds = await DataSource.find(params.id)
    if (!ds) {
      return response.notFound({ message: '数据源不存在' })
    }
    const deletedMeta = { name: ds.name, dialect: ds.dialect, database: ds.database }
    const deletedId = ds.id
    invalidateRuntime(ds.id)
    await ds.delete()
    await recordAuditEvent(ctx, {
      actorUserId: auth.user?.id ?? null,
      action: 'nl2sql_data_source.deleted',
      targetType: 'nl2sql_data_source',
      targetId: deletedId,
      metadata: deletedMeta,
    })
    return { data: { deleted: true } }
  }

  @ApiOperation({ summary: '测试外部数据源连通性' })
  @ApiResponse({ status: 200, description: '返回测试结果与表数量' })
  @ApiResponse({ status: 404, description: '数据源不存在' })
  async test(ctx: HttpContext) {
    const { auth, params, response } = ctx
    const ds = await DataSource.find(params.id)
    if (!ds) {
      return response.notFound({ message: '数据源不存在' })
    }

    invalidateRuntime(ds.id)
    const connection = connectionFromDataSource(ds)
    const executorKey = `manual-test:${ds.id}:${Date.now()}`
    const executor = getOrCreateExecutor(executorKey, ds.dialect, connection)
    try {
      const result = await executor.testConnection()
      const wasDisabled = ds.status === 'disabled'
      ds.lastTestedAt = DateTime.utc()
      if (result.ok) {
        if (!wasDisabled) ds.status = 'active'
        ds.lastError = null
      } else {
        if (!wasDisabled) ds.status = 'error'
        ds.lastError = result.error
      }
      await ds.save()
      await recordAuditEvent(ctx, {
        actorUserId: auth.user?.id ?? null,
        action: 'nl2sql_data_source.tested',
        outcome: result.ok ? 'success' : 'failure',
        targetType: 'nl2sql_data_source',
        targetId: ds.id,
        metadata: {
          name: ds.name,
          dialect: ds.dialect,
          ok: result.ok,
          tableCount: result.ok ? result.tableCount : undefined,
          error: result.ok ? undefined : result.error,
        },
      })
      return { data: { ...result, dataSource: ds.toDto() } }
    } finally {
      invalidateExecutor(executorKey)
    }
  }

  @ApiOperation({ summary: '刷新外部数据源 Schema 缓存并返回表列表' })
  @ApiResponse({ status: 200, description: '返回表结构概览' })
  @ApiResponse({ status: 404, description: '数据源不存在' })
  async refreshSchema({ params, response }: HttpContext) {
    const ds = await DataSource.find(params.id)
    if (!ds) {
      return response.notFound({ message: '数据源不存在' })
    }
    const runtime = refreshSchemaCache(ds)
    const tables = (await runtime.schemaStore.listTables?.()) ?? []
    return { data: { tableCount: tables.length, tables } }
  }

  @ApiOperation({
    summary: '导出外部数据源表与字段说明模板 (.xlsx)',
    description: '导出当前数据源的表结构、已有中文显示名与字段说明，编辑后可再导入更新。',
  })
  @ApiResponse({ status: 200, description: 'Excel (.xlsx) 文件流' })
  @ApiResponse({ status: 404, description: '数据源不存在' })
  async exportMetadata({ params, response }: HttpContext) {
    const ds = await DataSource.find(params.id)
    if (!ds) {
      return response.notFound({ message: '数据源不存在' })
    }

    try {
      const buffer = await exportDataSourceMetadataWorkbook(ds)
      const safeName = ds.name.replace(/[^\w\u4e00-\u9fa5-]+/g, '_') || `datasource_${ds.id}`
      const filename = encodeURIComponent(`${safeName}-表结构说明.xlsx`)
      response.header(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      )
      response.header('Content-Disposition', `attachment; filename*=UTF-8''${filename}`)
      return response.send(buffer)
    } catch (error) {
      const message = error instanceof Error ? error.message : 'export_metadata_failed'
      return response.badRequest({ message })
    }
  }

  @ApiOperation({
    summary: '导入外部数据源表与字段说明 (.xlsx / .csv)',
    description: '解析上传的 Excel 或 CSV 模板并更新表显示名、表说明及字段说明，自动刷新缓存。',
  })
  @ApiResponse({ status: 200, description: '导入成功并返回更新表/字段数' })
  @ApiResponse({ status: 400, description: '文件无效或列名不匹配' })
  @ApiResponse({ status: 404, description: '数据源不存在' })
  async importMetadata(ctx: HttpContext) {
    const { auth, params, request, response } = ctx
    const ds = await DataSource.find(params.id)
    if (!ds) {
      return response.notFound({ message: '数据源不存在' })
    }

    const file = request.file('file', {
      size: '10mb',
      extnames: ['xlsx', 'csv'],
    })
    if (!file || !file.isValid) {
      return response.badRequest({
        message: file?.errors?.[0]?.message ?? '请上传有效的 .xlsx 或 .csv 文件',
      })
    }
    if (!file.tmpPath) {
      return response.badRequest({ message: '无法读取上传的临时文件' })
    }

    const buffer = await readFile(file.tmpPath)
    try {
      const result = await importDataSourceMetadataFile(ds, buffer, file.clientName)
      await recordAuditEvent(ctx, {
        actorUserId: auth.user?.id ?? null,
        action: 'nl2sql_data_source.metadata_imported',
        targetType: 'nl2sql_data_source',
        targetId: ds.id,
        metadata: {
          name: ds.name,
          updatedTables: result.updatedTables,
          updatedColumns: result.updatedColumns,
        },
      })
      return { data: result }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'import_metadata_failed'
      return response.badRequest({ message })
    }
  }
}
