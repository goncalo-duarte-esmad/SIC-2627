// Unitários: a base de dados é substituída. Não precisam de infraestrutura.
import assert from 'node:assert/strict'
import { before, mock, test } from 'node:test'

Object.assign(process.env, {
  DB_HOST: 'x', DB_NAME: 'x', DB_USER: 'x', DB_PASSWORD: 'x', LOG_LEVEL: 'silent',
})
const global = {
  ruido_max_db: 80, duracao_min_min: 30, duracao_max_min: 120, antecedencia_reserva_horas: 24,
}
let service, modelos
before(async () => {
  modelos = await import('../../src/models/index.js')
  service = await import('../../src/services/regra.service.js')
  mock.method(modelos.RegraGlobal, 'findByPk', async () => global)
})

const combinar = async (locais, categorias = []) => {
  mock.method(modelos.RegraSpot, 'findAll', async () => locais)
  mock.method(modelos.SpotCategoria, 'findAll', async () => categorias)
  return service.efetivasDe([1, 2])
}

test('sem exceções, valem as regras globais', async () => {
  const [spot] = await combinar([])
  assert.equal(spot.ruido_max_db, 80)
  assert.equal(spot.duracao_max_min, 120)
  assert.deepEqual(spot.categorias_permitidas, [])
})

test('a duração do spot só pode ser mais restritiva; o ruído substitui o global', async () => {
  const [curto, longo] = await combinar([
    { id_spot: 1, duracao_max_min: 60, ruido_max_db: 90 },
    { id_spot: 2, duracao_max_min: 240, ruido_max_db: null },
  ])
  assert.deepEqual([curto.duracao_max_min, curto.ruido_max_db], [60, 90])
  assert.deepEqual([longo.duracao_max_min, longo.ruido_max_db], [120, 80])
})

test('cada spot só recebe as suas categorias', async () => {
  const [um, dois] = await combinar([], [
    { id_spot: 1, categoria_id: 3 }, { id_spot: 2, categoria_id: 4 }, { id_spot: 1, categoria_id: 5 },
  ])
  assert.deepEqual(um.categorias_permitidas, [3, 5])
  assert.deepEqual(dois.categorias_permitidas, [4])
})
