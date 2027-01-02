import { test } from '@japa/runner'

import { readArchiveLimited } from '#services/mineru_pdf_service'

function streamFromChunks(chunks: Buffer[]) {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(chunk)
      }
      controller.close()
    },
  })
}

test.group('MinerU PDF archive reader', () => {
  test('reads bodies exceeding declared Content-Length without locking the stream', async ({
    assert,
  }) => {
    const response = new Response(
      streamFromChunks([Buffer.from('ab'), Buffer.from('cd'), Buffer.from('ef')]),
      { headers: { 'content-length': '2' } }
    )
    const result = await readArchiveLimited(response, 10)
    assert.equal(result.toString('utf8'), 'abcdef')
  })

  test('throws the size-limit error when body exceeds both Content-Length and limit', async ({
    assert,
  }) => {
    const response = new Response(
      streamFromChunks([Buffer.from('ab'), Buffer.from('cd'), Buffer.from('efgh')]),
      { headers: { 'content-length': '2' } }
    )
    await assert.rejects(() => readArchiveLimited(response, 5), '文档解析结果超过大小限制')
  })

  test('does not pre-allocate over 4 MiB or pin oversized backing buffers for short bodies', async ({
    assert,
  }) => {
    const oversizedHeaderResponse = new Response(streamFromChunks([Buffer.from('ok')]), {
      headers: { 'content-length': String(64 * 1024 * 1024) },
    })
    const oversizedResult = await readArchiveLimited(oversizedHeaderResponse, 64 * 1024 * 1024)
    assert.equal(oversizedResult.toString('utf8'), 'ok')
    assert.equal(oversizedResult.byteLength, 2)

    const shortBodyBytes = 1024
    const declaredBytes = 2 * 1024 * 1024
    const shortResponse = new Response(streamFromChunks([Buffer.alloc(shortBodyBytes, 0x61)]), {
      headers: { 'content-length': String(declaredBytes) },
    })
    const shortResult = await readArchiveLimited(shortResponse, 64 * 1024 * 1024)
    assert.equal(shortResult.byteLength, shortBodyBytes)
    assert.isBelow(shortResult.buffer.byteLength, declaredBytes)

    const emptyResponse = new Response(streamFromChunks([]), {
      headers: { 'content-length': String(declaredBytes) },
    })
    const emptyResult = await readArchiveLimited(emptyResponse, 64 * 1024 * 1024)
    assert.equal(emptyResult.byteLength, 0)
    assert.isBelow(emptyResult.buffer.byteLength, declaredBytes)
  })
})
