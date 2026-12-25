// Integração: precisa de um MySQL vazio (TEST_DB_*). O spots-service é simulado.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { generateKeyPairSync } from 'node:crypto'
import http from 'node:http'
import { after, before, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import jwt from 'jsonwebtoken'
import request from 'supertest'
import { loadOpenapi } from '@spotlight/common'

const raiz = fileURLToPath(new URL('../..', import.meta.url))
const KEY = 'chave-interna-de-teste'
const chaves = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
})
const dia = (n) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10)

let api, sequelize, spots
let pedidosSpots = []
let spotsAvariado = false
let admin, artista, idArtista

const bearer = (token) => ({ Authorization: `Bearer ${token}` })
const interno = { 'X-Internal-Key': KEY }

async function conta(nome) {
  const dados = { email: `${nome}@teste.pt`, password: 'segredo1', nome_utilizador: nome }
  const r = await api.post('/api/auth/register').send(dados)
  assert.equal(r.status, 201, JSON.stringify(r.body))
  return { id: r.body.data.id_utilizador, token: await login(nome) }
}
async function login(nome, password = 'segredo1') {
  const r = await api.post('/api/utilizadores/login').send({ email: nome, password })
  assert.equal(r.status, 200, JSON.stringify(r.body))
  return r.body.token
}
const licenca = (n, extra) => ({
  numero_licenca: `LIC-${n}`,
  validade_licenca: dia(100),
  categoria_id: 1,
  ...extra,
})

before(async () => {
  spots = http.createServer((req, res) => {
    pedidosSpots.push(req)
    const existe = req.url === '/internal/categorias/1'
    res.statusCode = spotsAvariado ? 500 : existe ? 200 : 404
    res.end(JSON.stringify(existe ? { data: { categoria_id: 1, ativa: true } } : {}))
  })
  await new Promise((r) => spots.listen(0, r))

  Object.assign(process.env, {
    DB_HOST: process.env.TEST_DB_HOST ?? '127.0.0.1',
    DB_PORT: process.env.TEST_DB_PORT ?? '3306',
    DB_NAME: process.env.TEST_DB_NAME ?? 'spotlight_auth_test',
    DB_USER: process.env.TEST_DB_USER ?? 'root',
    DB_PASSWORD: process.env.TEST_DB_PASSWORD ?? '',
    DB_ALLOW_PUBLIC_KEY_RETRIEVAL: 'true',
    JWT_PRIVATE_KEY: chaves.privateKey,
    JWT_PUBLIC_KEY: chaves.publicKey,
    INTERNAL_API_KEY: KEY,
    SPOTS_URL: `http://127.0.0.1:${spots.address().port}`,
    ADMIN_EMAIL: 'admin@teste.pt',
    ADMIN_PASSWORD: 'admin-segredo',
    LOG_LEVEL: 'silent',
  })
  // Duas vezes: a migração tem de poder repetir-se em cada deploy.
  for (let i = 0; i < 2; i++) execFileSync(process.execPath, ['src/migrate.js'], { cwd: raiz })

  const { default: app } = await import('../../src/app.js')
  ;({ sequelize } = await import('../../src/models/index.js'))
  api = request(app)
  admin = await login('admin@teste.pt', 'admin-segredo')
})
after(async () => {
  await sequelize?.close()
  spots.close()
})

test('registo: valida campos e recusa duplicados', async () => {
  assert.equal((await api.post('/api/auth/register').send({})).status, 400)
  assert.equal((await api.post('/api/auth/register')).status, 400)
  await conta('ana')
  const r = await api
    .post('/api/auth/register')
    .send({ email: 'ana@teste.pt', password: 'segredo1', nome_utilizador: 'outra' })
  assert.equal(r.status, 409)
})

test('registos simultâneos com o mesmo email: só um é aceite', async () => {
  const pedido = (i) =>
    api
      .post('/api/auth/register')
      .send({ email: 'corrida@teste.pt', password: 'segredo1', nome_utilizador: `corrida${i}` })
  const estados = (await Promise.all([1, 2, 3, 4, 5].map(pedido))).map((r) => r.status).sort()
  assert.deepEqual(estados, [201, 409, 409, 409, 409])
})

test('o registo não permite escolher o perfil', async () => {
  const r = await api.post('/api/auth/register').send({
    email: 'esperto@teste.pt',
    password: 'segredo1',
    nome_utilizador: 'esperto',
    tipo: 'admin',
  })
  assert.equal(r.body.data.tipo, 'utilizador')
})

test('login: credenciais erradas 401, campos a mais 400', async () => {
  const mau = await api.post('/api/auth/login').send({ email: 'ana', password: 'errada' })
  assert.equal(mau.status, 401)
  const extra = await api.post('/api/auth/login').send({ email: 'ana', password: 'x', tipo: 'a' })
  assert.equal(extra.status, 400)
})

test('JWT: RS256, e recusa tokens HS256 forjados com a chave pública', async () => {
  const token = await login('ana')
  assert.equal(jwt.decode(token, { complete: true }).header.alg, 'RS256')
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url')
  const base = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: '1', role: 'admin', iss: 'spotlight-auth', aud: 'spotlight' })}`
  const { createHmac } = await import('node:crypto')
  const forjado = `${base}.${createHmac('sha256', chaves.publicKey).update(base).digest('base64url')}`
  assert.equal((await api.get('/api/utilizadores').set(bearer(forjado))).status, 401)
})

test('acessos: lista de contas só para admin, sem passwords', async () => {
  assert.equal((await api.get('/api/utilizadores')).status, 401)
  assert.equal((await api.get('/api/utilizadores').set(bearer(await login('ana')))).status, 403)
  const r = await api.get('/api/utilizadores').set(bearer(admin))
  assert.equal(r.status, 200)
  assert.ok(r.body.data.every((u) => !('password' in u)))
})

test('admin cria fiscal, que consegue autenticar-se', async () => {
  const dados = { email: 'f@teste.pt', password: 'segredo1', nome_utilizador: 'fiscal1' }
  const criar = (tipo) =>
    api.post('/api/utilizadores/contas').set(bearer(admin)).send({ ...dados, tipo })
  assert.equal((await criar('artista')).status, 400)
  assert.equal((await criar('fiscal')).status, 201)
  assert.equal(jwt.decode(await login('fiscal1')).role, 'fiscal')
})

test('perfil: atualiza, recusa vazio e dados iguais', async () => {
  const token = await login('ana')
  const patch = (body) => api.patch('/api/utilizadores/me').set(bearer(token)).send(body)
  assert.equal((await patch({})).status, 400)
  assert.equal((await patch({ nome_utilizador: 'ana' })).status, 400)
  assert.equal((await patch({ numero_telemovel: '12' })).status, 400)
  assert.equal((await patch({ numero_telemovel: '912345678' })).status, 200)
  assert.equal((await patch({ numero_telemovel: '' })).body.data.numero_telemovel, null)
})

test('licença: fica pendente e só é válida depois de aprovada', async () => {
  const { token } = await conta('rui')
  const pedir = (body) => api.post('/api/artistas').set(bearer(token)).send(body)
  assert.equal((await pedir(licenca('1', { numero_licenca: 'X-1' }))).status, 400)
  assert.equal((await pedir(licenca('1', { validade_licenca: '2027-02-30' }))).status, 400)
  assert.equal((await pedir(licenca('1', { validade_licenca: dia(-3) }))).status, 400)
  assert.equal((await pedir(licenca('1', { categoria_id: 99 }))).status, 404)

  const r = await pedir(licenca('1'))
  assert.equal(r.status, 201, JSON.stringify(r.body))
  artista = r.body.bearerToken
  idArtista = r.body.data.id_artista
  assert.equal(jwt.decode(artista).role, 'artista')

  const estado = () => api.get(`/internal/artistas/${idArtista}/licenca`).set(interno)
  assert.equal((await estado()).body.data.motivo, 'licenca_pendente')

  const decidir = (token, body) =>
    api.patch(`/api/artistas/${idArtista}/licenca`).set(bearer(token)).send(body)
  assert.equal((await decidir(artista, { estado_licenca: 'aprovada' })).status, 403)
  assert.equal((await decidir(admin, { estado_licenca: 'revogada' })).status, 400)
  assert.equal((await decidir(admin, { estado_licenca: 'aprovada' })).status, 200)
  assert.equal((await estado()).body.data.valida, true)
})

test('licença: tem de cobrir o dia da atuação', async () => {
  const r = await api.get(`/internal/artistas/${idArtista}/licenca?data=${dia(101)}`).set(interno)
  assert.equal(r.body.data.motivo, 'licenca_expirada')
})

test('artista que prolonga a validade volta a pendente', async () => {
  const mudar = await api
    .patch('/api/artistas/me')
    .set(bearer(artista))
    .send({ validade_licenca: dia(900) })
  assert.equal(mudar.body.data.estado_licenca, 'pendente')
  await api
    .patch(`/api/artistas/${idArtista}/licenca`)
    .set(bearer(admin))
    .send({ estado_licenca: 'aprovada' })
})

test('suspensão: idempotente e nunca encurtada', async () => {
  const url = `/internal/artistas/${idArtista}/suspensao`
  assert.equal((await api.put(url).send({ ate: dia(10) })).status, 401)
  const put = (ate) => api.put(url).set(interno).send({ ate })
  await put(dia(10))
  await put(dia(10))
  assert.equal((await put(dia(5))).body.data.suspensa_ate, dia(10))
  const r = await api.get(`/internal/artistas/${idArtista}/licenca`).set(interno)
  assert.equal(r.body.data.motivo, 'licenca_suspensa')

  const levantar = (token) =>
    api.delete(`/api/artistas/${idArtista}/suspensao`).set(bearer(token))
  assert.equal((await levantar(artista)).status, 403)
  assert.equal((await levantar(admin)).status, 200)
  const depois = await api.get(`/internal/artistas/${idArtista}/licenca`).set(interno)
  assert.equal(depois.body.data.valida, true)
})

test('artistas: listagem pública sem contactos, com as chaves dos clientes atuais', async () => {
  const token = await login('ana')
  const seguir = () =>
    api.post('/api/seguidores').set(bearer(token)).send({ id_artista: idArtista })
  assert.equal((await seguir()).status, 201)
  assert.equal((await seguir()).status, 409)

  const [linha] = (await api.get('/api/artistas?categoria_id=1')).body.data
  assert.ok(!('email' in linha) && !('password' in linha))
  assert.equal(linha.Artistum.Seguidors.length, 1)
  assert.deepEqual((await api.get('/api/artistas/top')).body.data, [{ name: 'rui', followers: 1 }])
  assert.equal((await api.get('/api/seguidores').set(bearer(token))).body.data.length, 1)
  const inversa = await api.get(`/api/seguidores?id_artista=${idArtista}`).set(bearer(token))
  assert.equal(inversa.body.total_seguidores, 1)
  const deixar = () => api.delete(`/api/seguidores/${idArtista}`).set(bearer(token))
  assert.equal((await deixar()).status, 200)
  assert.equal((await deixar()).status, 409)
})

test('admin promove, despromove e remove contas', async () => {
  const { id } = await conta('bia')
  const role = (body) => api.patch(`/api/utilizadores/${id}/role`).set(bearer(admin)).send(body)
  const promovida = await role({ tipo: 'artista', ...licenca('2') })
  assert.equal(promovida.status, 200, JSON.stringify(promovida.body))
  assert.equal(promovida.body.data.Artistum.estado_licenca, 'aprovada')
  assert.equal((await role({ tipo: 'utilizador' })).body.data.id_artista, null)
  const remover = (alvo) => api.delete(`/api/utilizadores/${alvo}`).set(bearer(admin))
  assert.equal((await remover(id)).status, 200)
  assert.equal((await remover(id)).status, 404)
  assert.equal((await remover(jwt.decode(admin).sub)).status, 409)
})

test('correlation ID chega ao spots-service e volta ao cliente', async () => {
  const { token } = await conta('eva')
  pedidosSpots = []
  const r = await api
    .post('/api/artistas')
    .set({ ...bearer(token), 'X-Correlation-Id': 'teste-correlacao-1' })
    .send(licenca('3'))
  assert.equal(r.status, 201)
  assert.equal(r.headers['x-correlation-id'], 'teste-correlacao-1')
  assert.equal(pedidosSpots[0].headers['x-correlation-id'], 'teste-correlacao-1')
  assert.equal(pedidosSpots[0].headers['x-internal-key'], KEY)
})

test('OpenAPI corresponde às rotas implementadas', async () => {
  const spec = loadOpenapi(new URL('../../openapi.yaml', import.meta.url))
  const documentadas = Object.entries(spec.paths).flatMap(([p, ops]) =>
    Object.keys(ops)
      .filter((m) => m !== 'parameters')
      .map((m) => [m, p]),
  )
  for (const [m, p] of documentadas) {
    // Sem autenticação nem dados: qualquer resposta serve, exceto "rota inexistente".
    const r = await api[m](p.replace(/\{\w+\}/, '999999'))
    assert.notEqual(r.body.message, 'Endpoint não encontrado', `${m} ${p}`)
  }
  const routers = ['auth', 'utilizador', 'artista', 'seguidor', 'internal']
  let implementadas = 0
  for (const nome of routers) {
    const { default: router } = await import(`../../src/routes/${nome}.routes.js`)
    for (const { route } of router.stack) implementadas += route ? Object.keys(route.methods).length : 0
  }
  assert.equal(documentadas.length, implementadas)
  assert.equal((await api.get('/api/auth/docs/')).status, 200)
})

test('spots-service avariado: repete e responde 503, sem afetar o resto', async () => {
  const { token } = await conta('leo')
  spotsAvariado = true
  pedidosSpots = []
  const r = await api.post('/api/artistas').set(bearer(token)).send(licenca('4'))
  assert.equal(r.status, 503)
  assert.equal(pedidosSpots.length, 2)
  assert.equal((await api.get('/api/utilizadores/me').set(bearer(token))).status, 200)
  // Com o circuito aberto deixa de incomodar o serviço avariado.
  for (let i = 0; i < 8; i++) await api.post('/api/artistas').set(bearer(token)).send(licenca('4'))
  const antes = pedidosSpots.length
  assert.equal((await api.post('/api/artistas').set(bearer(token)).send(licenca('4'))).status, 503)
  assert.equal(pedidosSpots.length, antes)
})
