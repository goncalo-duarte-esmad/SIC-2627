// Unitários: a base de dados é substituída. Não precisam de infraestrutura.
import assert from 'node:assert/strict'
import { generateKeyPairSync } from 'node:crypto'
import { afterEach, before, beforeEach, mock, test } from 'node:test'

const { privateKey, publicKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
})
Object.assign(process.env, {
  DB_HOST: 'x', DB_NAME: 'x', DB_USER: 'x', DB_PASSWORD: 'x', JWT_PRIVATE_KEY: privateKey,
  JWT_PUBLIC_KEY: publicKey, INTERNAL_API_KEY: 'x', SPOTS_URL: 'http://spots',
  RABBITMQ_URL: 'amqp://nao-usado', LOG_LEVEL: 'silent',
})

let service, modelos, artista, eventos
before(async () => {
  modelos = await import('../../src/models/index.js')
  service = await import('../../src/services/artista.service.js')
})
beforeEach(() => {
  mock.timers.enable({ apis: ['Date'], now: new Date('2027-01-10T12:00:00Z') })
  artista = {
    id_artista: 1, numero_licenca: 'LIC-1', validade_licenca: '2027-06-30',
    estado_licenca: 'aprovada', suspensa_ate: null, categoria_id: 1,
    update: async (novos) => Object.assign(artista, novos),
  }
  eventos = []
  mock.method(modelos.sequelize, 'transaction', (fn) => fn('tx'))
  mock.method(modelos.Artista, 'findByPk', async () => artista)
  mock.method(modelos.Utilizador, 'findOne', async () => ({
    id_utilizador: 10, nome_utilizador: 'ana', Artistum: artista,
  }))
  mock.method(modelos.sequelize.models.EventoPendente, 'create', async (e) => eventos.push(e))
})
afterEach(() => mock.reset())

test('estadoLicenca: cada motivo de invalidade', async () => {
  const motivo = async (dados, data) => {
    Object.assign(artista, { estado_licenca: 'aprovada', suspensa_ate: null }, dados)
    const r = await service.estadoLicenca(1, data)
    assert.equal(r.valida, r.motivo === null)
    return r.motivo
  }
  assert.equal(await motivo({}), null)
  assert.equal(await motivo({ estado_licenca: 'pendente' }), 'licenca_pendente')
  assert.equal(await motivo({ suspensa_ate: '2027-01-10' }), 'licenca_suspensa') // último dia incluído
  assert.equal(await motivo({ suspensa_ate: '2027-01-09' }), null)
  assert.equal(await motivo({}, '2027-06-30'), null)
  assert.equal(await motivo({}, '2027-07-01'), 'licenca_expirada') // conta o dia da atuação
})

test('suspender nunca encurta uma suspensão', async () => {
  await service.suspender(1, { ate: '2027-02-01' })
  assert.equal((await service.suspender(1, { ate: '2027-01-15' })).suspensa_ate, '2027-02-01')
  assert.equal((await service.suspender(1, { ate: '2027-03-01' })).suspensa_ate, '2027-03-01')
})

test('decidirLicenca: rejeitar exige motivo; a decisão emite um evento', async () => {
  await assert.rejects(service.decidirLicenca(1, { estado_licenca: 'rejeitada' }, '99'), { status: 400 })
  await assert.rejects(service.decidirLicenca(1, { estado_licenca: 'talvez' }, '99'), { status: 400 })
  assert.equal(eventos.length, 0)
  await service.decidirLicenca(1, { estado_licenca: 'rejeitada', motivo: 'Ilegível' }, '99')
  assert.equal(eventos[0].tipo, 'licenca.decidida')
  assert.deepEqual(eventos[0].dados, {
    id_artista: 1, estado_licenca: 'rejeitada', motivo: 'Ilegível', por: '99',
  })
})

test('atualizar: só o próprio artista faz a licença voltar a pendente', async () => {
  const nova = { validade_licenca: '2028-01-01' }
  await service.atualizar(1, nova, { peloProprio: false })
  assert.equal(artista.estado_licenca, 'aprovada')
  await service.atualizar(1, { validade_licenca: '2028-02-01' }, { peloProprio: true })
  assert.equal(artista.estado_licenca, 'pendente')
  artista.estado_licenca = 'revogada'
  await assert.rejects(service.atualizar(1, nova, { peloProprio: true }), { status: 403 })
})
