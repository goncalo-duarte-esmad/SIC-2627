import assert from 'node:assert/strict'
import { beforeEach, mock, test } from 'node:test'
import { Sequelize } from 'sequelize'
import { createMessaging, getCorrelationId, notFoundError, runWithCorrelation } from '../src/index.js'

process.env.RABBITMQ_URL = 'amqp://nao-usado'
const logger = { info() {}, warn() {}, error() {} }
const sequelize = new Sequelize({ dialect: 'mysql', logging: false }) // nunca chega a ligar-se
mock.method(sequelize, 'transaction', (_opcoes, fn) => fn('tx'))
const criar = () => createMessaging({ origem: 'teste', sequelize, logger, pausaMs: 1 })

let canal
beforeEach(() => {
  canal = { ack: mock.fn(), nack: mock.fn(), publish: mock.fn(), waitForConfirms: async () => {} }
})
const mensagem = (corpo) => ({ content: Buffer.from(JSON.stringify(corpo)) })
const evento = { id: 'e1', tipo: 'reserva.criada', correlation_id: 'pedido-123', dados: {} }

test('emitir grava na transação recebida, com o correlation ID', async () => {
  const m = criar()
  const create = mock.method(sequelize.models.EventoPendente, 'create', async () => {})
  await runWithCorrelation('pedido-123', () => m.emitir('reserva.criada', { id_reserva: 1 }, 'tx'))
  const [linha, opcoes] = create.mock.calls[0].arguments
  assert.equal(linha.correlation_id, 'pedido-123')
  assert.match(linha.id_evento, /^[0-9a-f-]{36}$/)
  assert.deepEqual(opcoes, { transaction: 'tx' })
})

test('sem RABBITMQ_URL, emitir não faz nada', async () => {
  delete process.env.RABBITMQ_URL
  const m = criar()
  process.env.RABBITMQ_URL = 'amqp://nao-usado'
  const create = mock.method(sequelize.models.EventoPendente, 'create', async () => {})
  await m.emitir('reserva.criada', {})
  assert.equal(create.mock.callCount(), 0)
})

test('os eventos só saem da outbox depois de o broker confirmar', async () => {
  const m = criar()
  const { EventoPendente } = sequelize.models
  mock.method(EventoPendente, 'findAll', async () => [{ seq: 7, id_evento: 'e1', tipo: 't', dados: {} }])
  const destroy = mock.method(EventoPendente, 'destroy', async () => 1)
  canal.waitForConfirms = async () => { throw new Error('recusado') }
  await assert.rejects(m.publicarPendentes(canal), /recusado/)
  assert.equal(destroy.mock.callCount(), 0)

  canal.waitForConfirms = async () => {}
  assert.equal(await m.publicarPendentes(canal), 1)
  assert.deepEqual(destroy.mock.calls[0].arguments[0], { where: { seq: [7] }, transaction: 'tx' })
})

test('consumir: confirma e mantém o correlation ID', async () => {
  let id
  await criar().tratar(canal, async () => { id = getCorrelationId() }, mensagem(evento))
  assert.equal(id, 'pedido-123')
  assert.equal(canal.ack.mock.callCount(), 1)
})

test('consumir: erro temporário volta à fila, erro definitivo e lixo vão para falhados', async () => {
  const requeue = () => canal.nack.mock.calls.at(-1).arguments[2]
  await criar().tratar(canal, async () => { throw new Error('BD em baixo') }, mensagem(evento))
  assert.equal(requeue(), true)
  await criar().tratar(canal, async () => { throw notFoundError('X', 1) }, mensagem(evento))
  assert.equal(requeue(), false)
  await criar().tratar(canal, async () => {}, { content: Buffer.from('{lixo') })
  assert.equal(requeue(), false)
  assert.equal(canal.ack.mock.callCount(), 0)
})
