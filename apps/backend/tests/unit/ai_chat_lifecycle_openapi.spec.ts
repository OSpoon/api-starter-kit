import testUtils from '@adonisjs/core/services/test_utils'
import openapi from '@foadonis/openapi/services/main'
import { test } from '@japa/runner'

test.group('AI chat lifecycle contract', (group) => {
  group.setup(() => testUtils.httpServer().start())

  test('documents conversation deletion and resource cleanup in the generated contract', async ({
    assert,
  }) => {
    const document = await openapi.buildDocument()
    const operation = document.paths['/api/v1/embed/ai-chat/conversations/{id}']?.delete
    assert.include(operation?.description ?? '', '释放内存中的隐私映射')
    assert.isDefined(operation?.responses['200'])
    assert.isDefined(operation?.responses['401'])
    assert.isDefined(operation?.responses['403'])
    assert.isDefined(operation?.security)
    assert.include(JSON.stringify(operation?.parameters), 'id')
  }).timeout(10_000)
})
