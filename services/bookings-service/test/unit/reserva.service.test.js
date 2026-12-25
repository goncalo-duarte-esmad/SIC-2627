// Unitários: a base de dados e os outros serviços são substituídos. Não precisam de infraestrutura.
import assert from 'node:assert/strict'
import { afterEach, before, beforeEach, mock, test } from 'node:test'

Object.assign(process.env, {
  DB_HOST: 'x', DB_NAME: 'x', DB_USER: 'x', DB_PASSWORD: 'x', JWT_PUBLIC_KEY: 'x',
  INTERNAL_API_KEY: 'x', AUTH_URL: 'http://auth', SPOTS_URL: 'http://spots',
  RABBITMQ_URL: 'amqp://nao-usado', LOG_LEVEL: 'silent',
})
const ana = { sub: '10', role: 'artista', id_artista: 1 }
const admin = { sub: '99', role: 'admin', id_artista: null }
const pedido = { id_spot: 1, data_evento: '2027-01-20', hora_inicio: '15:00', hora_fim: '16:00' }

let service, modelos, licenca, regras, criadas, eventos
before(async () => {
  modelos = await import('../../src/models/index.js')
  service = await import('../../src/services/reserva.service.js')
})
beforeEach(() => {
  mock.timers.enable({ apis: ['Date'], now: new Date('2027-01-10T12:00:00Z') })
  licenca = { valida: true, motivo: null, categoria_id: 1, nome_utilizador: 'ana' }
  regras = {
    localizacao: 'RIBEIRA', ativo: true, abertura: '10:00:00', fecho: '22:00:00',
    duracao_min_min: 30, duracao_max_min: 120, antecedencia_reserva_horas: 24, categorias_permitidas: [],
  }
  mock.method(globalThis, 'fetch', async (url) => {
    const data = url.host === 'auth' ? licenca : regras
    return new Response(JSON.stringify({ data }), { status: data ? 200 : 404 })
  })
  criadas = []
  eventos = []
  const { Reserva, ReservaBloco, Notificacao, sequelize } = modelos
  const guardar = async (dados, { transaction }) => {
    assert.equal(transaction, 'tx')
    criadas.push(dados)
    return { id_reserva: 5, ...dados }
  }
  mock.method(sequelize, 'transaction', (fn) => fn('tx'))
  mock.method(Reserva, 'create', guardar)
  mock.method(ReservaBloco, 'bulkCreate', guardar)
  mock.method(ReservaBloco, 'destroy', async () => 2)
  mock.method(Notificacao, 'create', guardar)
  mock.method(sequelize.models.EventoPendente, 'create', async (e, { transaction }) => {
    assert.equal(transaction, 'tx')
    eventos.push(e)
  })
})
afterEach(() => mock.reset())

function existe(dados) {
  const reserva = {
    id_reserva: 5, id_artista: 1, id_spot: 1, spot_local: 'RIBEIRA', estado: 'ativa', ...dados,
    update: mock.fn(async (novos) => Object.assign(reserva, novos)),
  }
  mock.method(modelos.Reserva, 'findByPk', async () => reserva)
  return reserva
}

test('criar: reserva, blocos, notificação e evento na mesma transação', async () => {
  existe()
  await service.criar(ana, pedido)
  const [reserva, blocos, notificacao] = criadas
  assert.equal(reserva.nome_artista, 'ana')
  assert.deepEqual(blocos.map((b) => b.bloco_inicio), ['15:00:00', '15:30:00'])
  assert.equal(notificacao.tipo, 'reserva_criada')
  assert.equal(eventos[0].tipo, 'reserva.criada')
  assert.deepEqual([eventos[0].dados.id_reserva, eventos[0].dados.por], [5, '10'])
})

test('criar: cada regra tem o seu código, e nada é gravado', async () => {
  const recusa = async (status, extra) => {
    await assert.rejects(service.criar(ana, { ...pedido, ...extra }), { status })
    assert.equal(criadas.length, 0)
  }
  await recusa(400, { hora_inicio: '15:10' })
  await recusa(400, { hora_inicio: '09:30', hora_fim: '10:30' })
  await recusa(400, { hora_fim: '17:30' })
  await recusa(409, { data_evento: '2027-01-09' })
  await recusa(409, { data_evento: '2027-01-11', hora_inicio: '11:30', hora_fim: '12:30' })
  regras.categorias_permitidas = [2]
  await recusa(400)
  regras.ativo = false
  await recusa(404)
  licenca.valida = false
  await recusa(403)
  licenca = null
  await recusa(403)
})

test('criar: bloco ocupado dá 409', async () => {
  mock.method(modelos.ReservaBloco, 'bulkCreate', async () => {
    throw Object.assign(new Error('dup'), { name: 'SequelizeUniqueConstraintError' })
  })
  await assert.rejects(service.criar(ana, pedido), { status: 409 })
  assert.equal(eventos.length, 0)
})

test('criar: repete em caso de deadlock e desiste à quinta', async () => {
  existe()
  const deadlock = Object.assign(new Error('deadlock'), { original: { code: 'ER_LOCK_DEADLOCK' } })
  let falhas = 2
  const transacao = mock.method(modelos.sequelize, 'transaction', async (fn) => {
    if (falhas-- > 0) throw deadlock
    return fn('tx')
  })
  await service.criar(ana, pedido)
  assert.equal(transacao.mock.callCount(), 3)
  falhas = Infinity
  await assert.rejects(service.criar(ana, pedido), /deadlock/)
  assert.equal(transacao.mock.callCount(), 8)
})

test('cancelar: a exatamente 24 h é permitido, um minuto depois não', async () => {
  const horario = { data_evento: '2027-01-11', hora_inicio: '12:00:00' }
  const reserva = existe(horario)
  await service.cancelar(5, ana)
  assert.equal(reserva.estado, 'cancelada')
  assert.equal(eventos[0].tipo, 'reserva.cancelada')

  existe(horario)
  mock.timers.tick(60_000)
  await assert.rejects(service.cancelar(5, ana), { status: 409 })
  await assert.rejects(service.cancelar(5, admin), { status: 400 }) // falta o motivo
  await service.cancelar(5, admin, 'Obras')
  assert.equal(eventos[1].dados.motivo, 'Obras')
})

test('cancelar: a reserva de outro artista não existe para quem pede', async () => {
  existe({ id_artista: 2, data_evento: '2027-02-01', hora_inicio: '12:00:00' })
  await assert.rejects(service.cancelar(5, ana), { status: 404 })
})
