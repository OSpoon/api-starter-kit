import { test } from '@japa/runner'
import readXlsxFile from 'read-excel-file/node'

import {
  buildMetadataWorkbookBuffer,
  mergeMetadataSheets,
  parseCsvMatrix,
} from '#nl2sql/schema/metadata_io'

test.group('nl2sql metadata_io', () => {
  test('round-trips multi-sheet xlsx export and merges table/column overrides', async ({
    assert,
  }) => {
    const buffer = await buildMetadataWorkbookBuffer([
      {
        tableName: 'orders',
        displayName: '订单表',
        comment: '核心交易订单',
        nativeComment: 'raw orders',
        columns: [
          {
            columnName: 'amount',
            dataType: 'numeric',
            displayName: '成交额',
            comment: '含税金额，单位元',
            nativeComment: 'amount',
          },
        ],
      },
    ])

    assert.isTrue(buffer.length > 0)
    const sheets = await readXlsxFile(buffer)
    assert.equal(sheets.length, 2)
    assert.equal(sheets[0]!.sheet, '表')
    assert.equal(sheets[1]!.sheet, 'orders')

    const parsedSheets = sheets.map((s) => {
      const headers = (s.data[0] ?? []).map((cell) => String(cell ?? '').trim())
      const rows = s.data.slice(1).map((row) => {
        const record: Record<string, string> = {}
        headers.forEach((h, idx) => {
          record[h] = String(row[idx] ?? '').trim()
        })
        return record
      })
      return { name: s.sheet, rows }
    })

    const merged = mergeMetadataSheets(null, parsedSheets)
    assert.equal(merged.updatedTables, 1)
    assert.equal(merged.updatedColumns, 1)
    assert.equal(merged.overrides.tables.orders?.displayName, '订单表')
    assert.equal(merged.overrides.tables.orders?.comment, '核心交易订单')
    assert.equal(merged.overrides.tables.orders?.columns?.amount?.displayName, '成交额')
    assert.equal(merged.overrides.tables.orders?.columns?.amount?.comment, '含税金额，单位元')
  })

  test('parses UTF-8 CSV with quotes and merges column descriptions', ({ assert }) => {
    const csv = '\uFEFF表名,字段名,显示名,字段说明\norders,status,订单状态,"1=已支付,2=已退款"\n'
    const matrix = parseCsvMatrix(csv)
    assert.equal(matrix.length, 2)
    assert.equal(matrix[1]![3], '1=已支付,2=已退款')

    const merged = mergeMetadataSheets(null, [
      {
        name: 'csv',
        rows: [
          {
            表名: matrix[1]![0]!,
            字段名: matrix[1]![1]!,
            显示名: matrix[1]![2]!,
            字段说明: matrix[1]![3]!,
          },
        ],
      },
    ])
    assert.equal(merged.updatedTables, 1)
    assert.equal(merged.updatedColumns, 1)
    assert.equal(merged.overrides.tables.orders?.columns?.status?.comment, '1=已支付,2=已退款')
  })

  test('rejects sheets without recognizable table or column headers', ({ assert }) => {
    assert.throws(
      () =>
        mergeMetadataSheets(null, [
          {
            name: 'invalid',
            rows: [{ foo: 'bar' }],
          },
        ]),
      /invalid_metadata_columns/
    )
  })
})
