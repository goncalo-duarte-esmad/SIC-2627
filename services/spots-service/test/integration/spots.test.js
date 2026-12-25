// Integração: precisa de um MySQL vazio (TEST_DB_*).
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { generateKeyPairSync } from 'node:crypto'
import { after, before, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import jwt from 'jsonwebtoken'
import request from 'supertest'
import { JWT_OPTIONS, loadOpenapi } from '@spotlight/common'

const KEY = 'chave-interna-de-teste'
const { privateKey, publicKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
})
const token = (role) => ({
  Authorization: `Bearer ${jwt.sign({ role }, privateKey, { ...JWT_OPTIONS, algorithm: 'RS256', subject: '1' })}`,
})
const admin = token('admin')
const artista = token('artista')
const interno = { 'X-Internal-Key': KEY }
const novo = { localizacao: 'BAIXA', longitude: -8.61, latitude: 41.15, abertura: '09:00', fecho: '20:00' }
let api, sequelize, consultas

before(async () => {
  Object.assign(process.env, {
    DB_HOST: process.env.TEST_DB_HOST ?? '127.0.0.1',
    DB_PORT: process.env.TEST_DB_PORT ?? '3306',
    DB_NAME: process.env.TEST_DB_NAME ?? 'spotlight_spots_test',
    DB_USER: process.env.TEST_DB_USER ?? 'root',
    DB_PASSWORD: process.env.TEST_DB_PASSWORD ?? '',
    DB_ALLOW_PUBLIC_KEY_RETRIEVAL: 'true',
    JWT_PUBLIC_KEY: publicKey,
    INTERNAL_API_KEY: KEY,
    LOG_LEVEL: 'silent',
  })
  const cwd = fileURLToPath(new URL('../..', import.meta.url))
  for (let i = 0; i < 2; i++) execFileSync(process.execPath, ['src/migrate.js'], { cwd })
  const { default: app } = await import('../../src/app.js')
  ;({ sequelize } = await import('../../src/models/index.js'))
  sequelize.options.logging = (sql) => consultas?.push(/FROM `(\w+)`/.exec(sql)?.[1])
  api = request(app)
})
after(() => sequelize?.close())

test('acessos: 401 sem token, 403 para quem não é admin', async () => {
  assert.equal((await api.get('/api/spots')).status, 401)
  assert.equal((await api.get('/api/spots').set(artista)).status, 200)
  assert.equal((await api.post('/api/spots').set(artista).send(novo)).status, 403)
  assert.equal((await api.patch('/api/regras').set(artista).send({ ruido_max_db: 60 })).status, 403)
})

test('CRUD de spots, com validações e desativação', async () => {
  const criar = (dados) => api.post('/api/spots').set(admin).send({ ...novo, ...dados })
  assert.equal((await api.post('/api/spots').set(admin)).status, 400)
  assert.equal((await criar({ abertura: '09:15' })).status, 400)
  assert.equal((await criar({ abertura: '21:00' })).status, 400)
  assert.equal((await criar({ latitude: 91 })).status, 400)

  const r = await criar()
  assert.equal(r.status, 201, JSON.stringify(r.body))
  const { id_spot: id, latitude } = r.body.data
  assert.strictEqual(latitude, 41.15)
  assert.equal(r.headers.location, `/api/spots/${id}`)
  assert.equal((await criar()).status, 409)
  assert.equal((await criar({ longitude: -8.62 })).status, 201) // partilhar só a latitude é válido

  const url = `/api/spots/${id}`
  const patch = (b) => api.patch(url).set(admin).send(b)
  assert.equal((await patch({})).status, 400)
  assert.equal((await patch({ id_spot: 9 })).status, 400)
  assert.equal((await patch({ fecho: '08:00' })).status, 400)
  assert.equal((await patch({ longitude: -8.62 })).status, 409)
  assert.equal((await patch({ localizacao: 'NOVA' })).body.data.localizacao, 'NOVA')

  assert.equal((await api.delete(url).set(admin)).status, 200)
  const lista = async (q, quem) => (await api.get(`/api/spots${q}`).set(quem)).body.data
  assert.ok(!(await lista('', admin)).some((s) => s.id_spot === id))
  assert.ok(!(await lista('?inativos=true', artista)).some((s) => s.id_spot === id))
  assert.ok((await lista('?inativos=true', admin)).some((s) => s.id_spot === id))
  assert.equal((await patch({ ativo: true })).body.data.ativo, true)
  assert.equal((await api.get('/api/spots/9999').set(admin)).status, 404)
  assert.equal((await api.get('/api/spots/abc').set(admin)).status, 400)
})

test('criações simultâneas nas mesmas coordenadas: só uma é aceite', async () => {
  const pedidos = [1, 2, 3, 4].map(() =>
    api.post('/api/spots').set(admin).send({ ...novo, latitude: 41.2 }),
  )
  const estados = (await Promise.all(pedidos)).map((r) => r.status).sort()
  assert.deepEqual(estados, [201, 409, 409, 409])
})

test('CRUD de categorias; desativada deixa de ser válida para o auth-service', async () => {
  const criar = () => api.post('/api/categorias').set(admin).send({ nome_categoria: 'Magia' })
  const { body } = await criar()
  assert.equal((await criar()).status, 409)
  const id = body.data.categoria_id
  assert.equal((await api.get(`/internal/categorias/${id}`)).status, 401)
  const ativa = async () =>
    (await api.get(`/internal/categorias/${id}`).set(interno)).body.data.ativa
  assert.strictEqual(await ativa(), true)
  assert.equal((await api.delete(`/api/categorias/${id}`).set(admin)).status, 200)
  assert.strictEqual(await ativa(), false)
  const patch = await api.patch(`/api/categorias/${id}`).set(admin).send({ ativa: true })
  assert.equal(patch.body.data.ativa, true)
})

test('regras: as locais combinam-se com as globais', async () => {
  const url = '/api/spots/1/regras'
  const ler = async () => (await api.get(url).set(artista)).body.data
  assert.equal((await ler()).duracao_max_min, 120)
  const put = (b) => api.put(url).set(admin).send(b)
  assert.equal((await put({ duracao_max_min: 45 })).status, 400)
  assert.equal((await put({ categorias_permitidas: [999] })).status, 404)
  const r = await put({ duracao_max_min: 240, categorias_permitidas: [1, 1, 2] })
  assert.equal(r.status, 200, JSON.stringify(r.body))
  assert.equal(r.body.data.duracao_max_min, 120) // o spot não pode exceder o limite global
  assert.deepEqual(r.body.data.categorias_permitidas, [1, 2])

  const global = (b) => api.patch('/api/regras').set(admin).send(b)
  assert.equal((await global({ duracao_min_min: 180 })).status, 400)
  assert.equal((await global({ ruido_max_db: 75 })).status, 200)
  assert.equal((await ler()).ruido_max_db, 75)

  const contrato = (await api.get('/internal/spots/1/regras').set(interno)).body.data
  assert.equal(contrato.abertura, '09:00:00')
  assert.equal(contrato.ativo, true)
  assert.equal((await api.delete(url).set(admin)).status, 200)
  assert.deepEqual((await ler()).categorias_permitidas, [])
})

test('GraphQL: o mapa não consulta regras; com regras não há N+1', async () => {
  const gql = (query, variables) => api.post('/api/graphql').set(artista).send({ query, variables })
  assert.equal((await api.post('/api/graphql').send({ query: '{ spots { id_spot } }' })).status, 401)

  consultas = []
  const mapa = await gql('{ spots { id_spot latitude longitude } }')
  assert.equal(mapa.status, 200, JSON.stringify(mapa.body))
  assert.deepEqual(Object.keys(mapa.body.data.spots[0]), ['id_spot', 'latitude', 'longitude'])
  assert.deepEqual(consultas, ['Spot'])

  consultas = []
  const completo = await gql('{ spots { id_spot regras { ruido_max_db duracao_max_min } } }')
  assert.equal(completo.body.data.spots.find((s) => s.id_spot === 4).regras.ruido_max_db, 70)
  assert.equal(consultas.length, 4)
  consultas = undefined

  const q = 'query ($id: Int!) { spot(id_spot: $id) { localizacao } }'
  assert.equal((await gql(q, { id: 4 })).body.data.spot.localizacao, 'RIBEIRA')
  assert.equal((await gql(q, { id: 9999 })).body.data.spot, null)
  assert.ok((await gql('{ naoExiste }')).body.errors)
  assert.ok((await gql('{ categorias { nome_categoria } regrasGlobais { ruido_max_db } }')).body.data)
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
  for (const nome of ['spot', 'categoria', 'regra', 'graphql', 'internal']) {
    const { default: router } = await import(`../../src/routes/${nome}.routes.js`)
    for (const { route } of router.stack) implementadas += route ? Object.keys(route.methods).length : 0
  }
  assert.equal(documentadas.length, implementadas)
  assert.equal((await api.get('/api/spots/docs/')).status, 200)
})
