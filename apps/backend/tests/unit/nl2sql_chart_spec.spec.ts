import { test } from '@japa/runner'

import { inferNl2SqlChartSpec } from '#nl2sql/query/chart_spec'

test.group('NL2SQL chart spec inference', () => {
  test('infers a line chart for date-series numeric results', ({ assert }) => {
    const spec = inferNl2SqlChartSpec(
      ['order_date', 'revenue', 'orders'],
      [
        ['2026-12-01', 1200, 10],
        ['2026-12-02', '1500.5', 14],
      ]
    )

    assert.isNotNull(spec)
    assert.equal(spec?.type, 'line')
    if (spec?.type === 'line') {
      assert.equal(spec.xKey, 'order_date')
      assert.deepEqual(spec.yKeys, ['revenue', 'orders'])
      assert.equal(spec.points[1].revenue, 1500.5)
    }
  })

  test('infers a bar chart for categorical comparisons', ({ assert }) => {
    const spec = inferNl2SqlChartSpec(
      ['region', 'sales'],
      [
        ['华东', 300],
        ['华南', 180],
      ]
    )

    assert.equal(spec?.type, 'bar')
  })

  test('infers a metric card for single-row numeric aggregates', ({ assert }) => {
    const spec = inferNl2SqlChartSpec(['total_users', 'active_users'], [[100, 82]])

    assert.deepEqual(spec, {
      type: 'metric',
      metrics: [
        { key: 'total_users', value: 100 },
        { key: 'active_users', value: 82 },
      ],
    })
  })

  test('returns null for text-only or empty results', ({ assert }) => {
    assert.isNull(inferNl2SqlChartSpec(['name', 'email'], [['a', 'a@example.com']]))
    assert.isNull(inferNl2SqlChartSpec(['a', 'b'], []))
  })
})
