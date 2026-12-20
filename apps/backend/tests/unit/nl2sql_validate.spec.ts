import { test } from '@japa/runner'

import nl2sqlConfig from '#config/nl2sql'
import { assertExternalDatabaseTarget, PrimaryDatabaseBlockedError } from '#nl2sql/sql/execute'
import { analyzeReadOnlySql, SQLValidationError } from '#nl2sql/sql/validate'

test.group('nl2sql read-only sql validation', () => {
  test('allows single SELECT and CTE queries on business schema', ({ assert }) => {
    const tables = analyzeReadOnlySql(
      'WITH recent AS (SELECT id, total FROM orders WHERE total > 10) SELECT COUNT(*) FROM recent',
      { dialect: 'postgres', businessSchema: 'public' }
    )
    assert.deepEqual(tables, ['orders', 'recent'])
  })

  test('blocks DML, DDL, multi-statement, and system schemas', ({ assert }) => {
    const blocked = [
      'DELETE FROM orders',
      'UPDATE orders SET total = 0',
      'INSERT INTO orders (id) VALUES (1)',
      'DROP TABLE orders',
      'SELECT * FROM orders; SELECT * FROM users',
      'SELECT * FROM pg_catalog.pg_tables',
      'SELECT * FROM information_schema.tables',
      'SELECT * FROM pg_stat_activity',
    ]

    for (const sql of blocked) {
      assert.throws(
        () => analyzeReadOnlySql(sql, { dialect: 'postgres', businessSchema: 'public' }),
        SQLValidationError
      )
    }
  })

  test('blocks external data source pointing at primary application database', ({ assert }) => {
    const primary = nl2sqlConfig.primaryDatabase
    assert.throws(
      () => assertExternalDatabaseTarget('postgres', primary.host, primary.port, primary.database),
      PrimaryDatabaseBlockedError
    )
    assert.doesNotThrow(() =>
      assertExternalDatabaseTarget('postgres', '10.0.0.99', 5432, 'external_analytics')
    )
    assert.doesNotThrow(() =>
      assertExternalDatabaseTarget('mysql', primary.host, 3306, primary.database)
    )
  })
})
