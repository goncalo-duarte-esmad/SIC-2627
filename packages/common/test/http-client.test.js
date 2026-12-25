import assert from 'node:assert/strict'
import { mock, test } from 'node:test'
import { createServiceClient } from '../src/index.js'

const cliente = () => createServiceClient({ name: 'x', baseUrl: 'http://x', internalKey: 'k' })
const falhar = () => mock.method(globalThis, 'fetch', async () => { throw new Error('em baixo') })

test('GET repete uma vez e depois responde 503', async () => {
  const pedidos = falhar()
  await assert.rejects(cliente().request('GET', '/a'), { status: 503 })
  assert.equal(pedidos.mock.callCount(), 2)
})

test('POST não idempotente nunca é repetido', async () => {
  const pedidos = falhar()
  await assert.rejects(cliente().request('POST', '/a', { body: {} }), { status: 503 })
  assert.equal(pedidos.mock.callCount(), 1)
})

test('404 é uma resposta válida: não repete nem abre o circuito', async () => {
  const pedidos = mock.method(globalThis, 'fetch', async () => new Response('{}', { status: 404 }))
  const c = cliente()
  for (let i = 0; i < 8; i++) assert.equal((await c.request('GET', '/a')).status, 404)
  assert.equal(pedidos.mock.callCount(), 8)
})

test('com o circuito aberto, deixa de chamar o serviço', async () => {
  const pedidos = falhar()
  const c = cliente()
  for (let i = 0; i < 10; i++) await assert.rejects(c.request('GET', '/a'), { status: 503 })
  assert.ok(pedidos.mock.callCount() <= 6, `${pedidos.mock.callCount()} chamadas`)
})
