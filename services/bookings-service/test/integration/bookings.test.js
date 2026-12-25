// Integração: precisa de um MySQL vazio (TEST_DB_*). O auth e o spots são simulados.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { generateKeyPairSync } from 'node:crypto'
import http from 'node:http'
import { after, before, beforeEach, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import jwt from 'jsonwebtoken'
import request from 'supertest'
import { JWT_OPTIONS, agoraEmPortugal, instanteEmPortugal, loadOpenapi } from '@spotlight/common'

const KEY = 'chave-interna-de-teste'
const { privateKey, publicKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
})
const token = (role, id_artista = null) => ({
  Authorization: `Bearer ${jwt.sign({ role, id_artista }, privateKey, { ...JWT_OPTIONS, algorithm: 'RS256', subject: String(id_artista ?? 99) })}`,
})
const [ana, rui, admin, fiscal] = [token('artista', 1), token('artista', 2), token('admin'), token('fiscal')]
const interno = { 'X-Internal-Key': KEY }
const dia = (n) => agoraEmPortugal(new Date(Date.now() + n * 86_400_000)).data

let api, modelos, stub, licenca, regras, chamadas
const pedido = (extra) => ({ id_spot: 1, data_evento: dia(5), hora_inicio: '15:00', hora_fim: '16:00', ...extra })
const reservar = (quem, extra) => api.post('/api/reservas').set(quem).send(pedido(extra))

before(async () => {
  stub = http.createServer((req, res) => {
    chamadas.push(req.headers['x-correlation-id'])
    const data = req.url.startsWith('/internal/artistas') ? licenca : regras
    res.statusCode = data === 'erro' ? 500 : data ? 200 : 404
    res.end(JSON.stringify({ data }))
  })
  await new Promise((r) => stub.listen(0, r))
  const url = `http://127.0.0.1:${stub.address().port}`
  Object.assign(process.env, {
    DB_HOST: process.env.TEST_DB_HOST ?? '127.0.0.1',
    DB_PORT: process.env.TEST_DB_PORT ?? '3306',
    DB_NAME: process.env.TEST_DB_NAME ?? 'spotlight_bookings_test',
    DB_USER: process.env.TEST_DB_USER ?? 'root',
    DB_PASSWORD: process.env.TEST_DB_PASSWORD ?? '',
    DB_ALLOW_PUBLIC_KEY_RETRIEVAL: 'true',
    JWT_PUBLIC_KEY: publicKey,
    INTERNAL_API_KEY: KEY,
    AUTH_URL: url,
    SPOTS_URL: url,
    LOG_LEVEL: 'silent',
  })
  const cwd = fileURLToPath(new URL('../..', import.meta.url))
  for (let i = 0; i < 2; i++) execFileSync(process.execPath, ['src/migrate.js'], { cwd })
  const { default: app } = await import('../../src/app.js')
  modelos = await import('../../src/models/index.js')
  api = request(app)
})
beforeEach(async () => {
  chamadas = []
  licenca = { valida: true, motivo: null, categoria_id: 1, nome_utilizador: 'ana' }
  regras = {
    id_spot: 1, localizacao: 'RIBEIRA', ativo: true, abertura: '10:00:00', fecho: '22:00:00',
    duracao_min_min: 30, duracao_max_min: 120, antecedencia_reserva_horas: 24,
    categorias_permitidas: [],
  }
  await modelos.Reserva.destroy({ where: {} })
  await modelos.Notificacao.destroy({ where: {} })
})
after(async () => {
  await modelos?.sequelize.close()
  stub.close()
})

// Escreve direto na BD para simular horários que a API não deixaria reservar.
async function reservaDaquiA(horas) {
  const { data, hora } = agoraEmPortugal(new Date(Date.now() + horas * 3_600_000))
  return modelos.Reserva.create({
    id_spot: 1, id_artista: 1, spot_local: 'RIBEIRA', nome_artista: 'ana',
    data_emissao: dia(0), data_evento: data, hora_inicio: hora, hora_fim: '23:59:59',
  })
}

test('hora de Portugal: verão, inverno e dias de mudança', () => {
  const iso = (d, h) => instanteEmPortugal(d, h).toISOString()
  assert.equal(iso('2027-01-15', '15:00'), '2027-01-15T15:00:00.000Z')
  assert.equal(iso('2027-07-15', '15:00:00'), '2027-07-15T14:00:00.000Z')
  assert.equal(iso('2027-03-28', '00:30'), '2027-03-28T00:30:00.000Z')
  assert.equal(iso('2027-03-28', '10:00'), '2027-03-28T09:00:00.000Z')
  assert.equal(iso('2027-10-31', '10:00'), '2027-10-31T10:00:00.000Z')
})

test('criar reserva: 201, com notificação e correlation ID propagado', async () => {
  const r = await reservar({ ...ana, 'X-Correlation-Id': 'teste-reserva-1' })
  assert.equal(r.status, 201, JSON.stringify(r.body))
  assert.equal(r.body.data.spot_local, 'RIBEIRA')
  assert.equal(r.headers.location, `/api/reservas/${r.body.data.id_reserva}`)
  assert.deepEqual(chamadas, ['teste-reserva-1', 'teste-reserva-1'])
  const n = (await api.get('/api/notificacoes').set(ana)).body.data
  assert.equal(n[0].tipo, 'reserva_criada')
})

test('criar reserva: recusas', async () => {
  const estado = async (extra, quem = ana) => (await reservar(quem, extra)).status
  assert.equal((await api.post('/api/reservas').send(pedido())).status, 401)
  assert.equal(await estado({}, admin), 403)
  assert.equal((await api.post('/api/reservas').set(ana)).status, 400)
  assert.equal(await estado({ hora_inicio: '15:10' }), 400)
  assert.equal(await estado({ hora_inicio: '16:00' }), 400)
  assert.equal(await estado({ data_evento: '2027-02-30' }), 400)
  assert.equal(await estado({ hora_inicio: '09:00', hora_fim: '10:30' }), 400) // fora do horário
  assert.equal(await estado({ hora_fim: '18:00' }), 400) // mais de 2 h
  assert.equal(await estado({ data_evento: dia(-1) }), 409)
  assert.equal(await estado({ data_evento: dia(0), hora_inicio: '21:30', hora_fim: '22:00' }), 409)

  regras.categorias_permitidas = [2]
  assert.equal(await estado({}), 400)
  regras = null
  assert.equal(await estado({}), 404)
  licenca = { valida: false, motivo: 'licenca_suspensa' }
  const r = await reservar(ana)
  assert.equal(r.status, 403)
  assert.match(r.body.message, /suspensa/)
  assert.equal(await modelos.Reserva.count(), 0)
})

test('sobreposição: parcial é recusada, contígua é aceite', async () => {
  assert.equal((await reservar(ana)).status, 201)
  assert.equal((await reservar(rui, { hora_inicio: '15:30', hora_fim: '16:30' })).status, 409)
  assert.equal((await reservar(rui, { hora_inicio: '14:00', hora_fim: '16:00' })).status, 409)
  assert.equal((await reservar(rui, { hora_inicio: '16:00', hora_fim: '17:00' })).status, 201)
  assert.equal((await reservar(rui, { id_spot: 2 })).status, 201)
})

test('20 reservas simultâneas sobrepostas: exatamente uma é aceite', async () => {
  const horarios = [
    { hora_inicio: '15:00', hora_fim: '17:00' },
    { hora_inicio: '15:30', hora_fim: '16:30' },
    { hora_inicio: '16:00', hora_fim: '18:00' },
    { hora_inicio: '16:00', hora_fim: '16:30' },
  ]
  const respostas = await Promise.all(
    Array.from({ length: 20 }, (_, i) => reservar(i % 2 ? ana : rui, horarios[i % 4])),
  )
  const estados = respostas.map((r) => r.status)
  assert.equal(estados.filter((s) => s === 201).length, 1, estados.join())
  assert.equal(estados.filter((s) => s === 409).length, 19, estados.join())
  assert.equal(await modelos.Reserva.count(), 1)
})

test('cancelar: artista até 24 h antes; depois só a Autarquia, com motivo', async () => {
  const cancelar = (r, quem, q = '') => api.delete(`/api/reservas/${r.id_reserva}${q}`).set(quem)
  const cedo = await reservaDaquiA(24.1)
  assert.equal((await cancelar(cedo, rui)).status, 404)
  assert.equal((await cancelar(cedo, fiscal)).status, 403)
  licenca = regras = 'erro' // não depende dos outros serviços
  assert.equal((await cancelar(cedo, ana)).status, 200)
  assert.equal((await cancelar(cedo, ana)).status, 409)

  const tarde = await reservaDaquiA(23.9)
  assert.equal((await cancelar(tarde, ana)).status, 409)
  assert.equal((await cancelar(tarde, admin)).status, 400)
  const r = await cancelar(tarde, admin, '?motivo=Obras')
  assert.equal(r.status, 200)
  assert.equal(r.body.data.motivo_cancelamento, 'Obras')
  assert.equal(chamadas.length, 0)
})

test('cancelar liberta o horário e mantém o histórico', async () => {
  const { body } = await reservar(ana)
  await api.delete(`/api/reservas/${body.data.id_reserva}`).set(ana)
  assert.equal((await reservar(rui)).status, 201)
  const listar = (quem, q) => api.get(`/api/reservas?${q}`).set(quem)
  assert.equal((await listar(ana, 'id_artista=1')).body.data.length, 0)
  assert.equal((await listar(ana, 'id_artista=1&estado=cancelada')).body.data.length, 1)
  assert.equal((await listar(rui, 'id_artista=1&estado=cancelada')).status, 403)
  assert.equal((await listar(fiscal, 'estado=todas')).body.data.length, 2)
  assert.equal((await listar(ana, 'data=ontem')).status, 400)
})

test('reagendar: pode sobrepor-se a si própria, não a outra', async () => {
  const { body } = await reservar(ana)
  await reservar(rui, { hora_inicio: '17:00', hora_fim: '18:00' })
  const patch = (b, quem = ana) =>
    api.patch(`/api/reservas/${body.data.id_reserva}`).set(quem).send(b)
  const r = await patch({ hora_inicio: '15:30', hora_fim: '16:30' })
  assert.equal(r.status, 200, JSON.stringify(r.body))
  assert.equal(r.body.data.hora_inicio, '15:30:00')
  assert.equal((await patch({ hora_fim: '17:30' })).status, 409)
  assert.equal((await patch({ hora_fim: '23:00' })).status, 400)
  assert.equal((await patch({ hora_fim: '17:00' }, rui)).status, 404)
  // A tentativa falhada não pode ter perdido os blocos originais.
  assert.equal((await reservar(rui, { hora_inicio: '16:00', hora_fim: '16:30' })).status, 409)
})

test('disponibilidade: assinala blocos ocupados', async () => {
  await reservar(ana)
  const r = await api.get(`/api/reservas/disponibilidade?id_spot=1&data=${dia(5)}`).set(rui)
  assert.equal(r.status, 200, JSON.stringify(r.body))
  assert.equal(r.body.data.blocos.length, 24)
  const ocupados = r.body.data.blocos.filter((b) => b.ocupado).map((b) => b.hora_inicio)
  assert.deepEqual(ocupados, ['15:00:00', '15:30:00'])
  const hoje = await api.get(`/api/reservas/disponibilidade?id_spot=1&data=${dia(0)}`).set(rui)
  assert.ok(hoje.body.data.blocos.every((b) => !b.disponivel))
})

test('atalhos usados pelos clientes atuais', async () => {
  await reservar(ana)
  const total = async (url, quem) => (await api.get(url).set(quem)).body.data.length
  assert.equal(await total('/api/reservas/artista/me', ana), 1)
  assert.equal(await total('/api/reservas/artista/1', rui), 1)
  assert.equal(await total(`/api/reservas/spot/1/?date=${dia(5)}`, rui), 1)
  assert.equal(await total(`/api/reservas/spot/1?date=${dia(6)}`, rui), 0)
})

test('rotas internas: reserva em curso, estatísticas e notificação idempotente', async () => {
  const get = (url) => api.get(`/internal${url}`).set(interno)
  assert.equal((await api.get('/internal/reservas/ativa')).status, 401)
  const ativa = async () =>
    (await get('/reservas/ativa?id_spot=1&id_artista=1')).body.data
  assert.equal(await ativa(), null)
  const { data } = agoraEmPortugal()
  await modelos.Reserva.create({
    id_spot: 1, id_artista: 1, spot_local: 'RIBEIRA', nome_artista: 'ana', data_emissao: data,
    data_evento: data, hora_inicio: '00:00:00', hora_fim: '23:59:59',
  })
  assert.equal((await ativa()).id_artista, 1)

  await reservar(ana)
  const [linha] = (await get(`/reservas/estatisticas?de=${dia(1)}&ate=${dia(9)}`)).body.data
  assert.deepEqual(linha, {
    id_spot: 1, spot_local: 'RIBEIRA', ativas: 1, canceladas: 0, minutos_reservados: 60,
  })

  const notificar = () =>
    api.post('/internal/notificacoes').set(interno)
      .send({ id_artista: 2, tipo: 'penalizacao', mensagem: 'x', referencia: 'penalizacao:1' })
  assert.equal((await notificar()).status, 201)
  assert.equal((await notificar()).status, 200)
  const [n, ...resto] = (await api.get('/api/notificacoes').set(rui)).body.data
  assert.equal(resto.length, 0)
  const url = `/api/notificacoes/${n.id_notificacao}`
  assert.equal((await api.patch(url).set(ana).send({ lida: true })).status, 404)
  assert.equal((await api.patch(url).set(rui).send({ lida: true })).body.data.lida, true)
  assert.equal((await api.delete(url).set(rui)).status, 204)
})

test('OpenAPI corresponde às rotas implementadas', async () => {
  const spec = loadOpenapi(new URL('../../openapi.yaml', import.meta.url))
  const documentadas = Object.entries(spec.paths).flatMap(([p, ops]) =>
    Object.keys(ops).filter((m) => m !== 'parameters').map((m) => [m, p]),
  )
  for (const [m, p] of documentadas) {
    const r = await api[m](p.replace(/\{\w+\}/, '999999'))
    assert.notEqual(r.body.message, 'Endpoint não encontrado', `${m} ${p}`)
  }
  let implementadas = 0
  for (const nome of ['reserva', 'notificacao', 'internal']) {
    const { default: router } = await import(`../../src/routes/${nome}.routes.js`)
    for (const { route } of router.stack) implementadas += route ? Object.keys(route.methods).length : 0
  }
  assert.equal(documentadas.length, implementadas)
  assert.equal((await api.get('/api/reservas/docs/')).status, 200)
})

// No fim: deixa o circuito aberto.
test('auth ou spots em falha: 503 e nada é gravado', async () => {
  licenca = 'erro'
  assert.equal((await reservar(ana)).status, 503)
  assert.equal(await modelos.Reserva.count(), 0)
})
