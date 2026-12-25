import { notFoundError, validationError } from '@spotlight/common'
import logger from '../config/logger.js'
import { Categoria, RegraGlobal, RegraSpot, SpotCategoria, sequelize } from '../models/index.js'
import { regrasGlobais, regrasLocais, validar } from '../utils/validacao.js'
import * as spotService from './spot.service.js'

export const obterGlobal = () => RegraGlobal.findByPk(1, { attributes: { exclude: ['id'] } })

export async function atualizarGlobal(dados, idAdmin) {
  const alteracoes = validar(dados, regrasGlobais)
  await sequelize.transaction(async (transaction) => {
    const global = await RegraGlobal.findByPk(1, { transaction, lock: true })
    global.set(alteracoes)
    if (global.duracao_min_min > global.duracao_max_min) {
      throw validationError({ duracao_min_min: ['Não pode ser maior do que duracao_max_min.'] })
    }
    await global.save({ transaction })
  })
  logger.info({ evento: 'regras_globais_alteradas', alteracoes, por: idAdmin })
  return obterGlobal()
}

// Junta as regras do spot às globais. A duração do spot só pode ser mais restritiva.
const combinar = (idSpot, global, local, categorias) => ({
  id_spot: idSpot,
  ruido_max_db: local?.ruido_max_db ?? global.ruido_max_db,
  duracao_min_min: global.duracao_min_min,
  duracao_max_min: Math.min(local?.duracao_max_min ?? Infinity, global.duracao_max_min),
  antecedencia_reserva_horas: global.antecedencia_reserva_horas,
  observacoes: local?.observacoes ?? null,
  categorias_permitidas: categorias,
})

// Três consultas para qualquer número de spots (o GraphQL usa isto para evitar N+1).
export async function efetivasDe(idsSpots) {
  const where = { id_spot: [...idsSpots] }
  const [global, locais, categorias] = await Promise.all([
    obterGlobal(),
    RegraSpot.findAll({ where }),
    SpotCategoria.findAll({ where }),
  ])
  return idsSpots.map((id) =>
    combinar(
      id,
      global,
      locais.find((r) => r.id_spot === id),
      categorias.filter((c) => c.id_spot === id).map((c) => c.categoria_id),
    ),
  )
}

export async function obterDoSpot(id) {
  const spot = await spotService.obter(id)
  const [regras] = await efetivasDe([spot.id_spot])
  return regras
}

// PUT: substitui todas as exceções do spot; o que não vier volta a seguir a regra global.
export async function definirDoSpot(id, dados, idAdmin) {
  const { categorias_permitidas = [], ...campos } = validar(dados, regrasLocais)
  const spot = await spotService.obter(id)
  const ids = [...new Set(categorias_permitidas)]
  const existentes = await Categoria.findAll({ where: { categoria_id: ids, ativa: true } })
  const emFalta = ids.filter((c) => !existentes.some((e) => e.categoria_id === c))
  if (emFalta.length > 0) throw notFoundError('Categoria', emFalta.join(', '))

  const { id_spot } = spot
  await sequelize.transaction(async (transaction) => {
    const vazia = { ruido_max_db: null, duracao_max_min: null, observacoes: null }
    await RegraSpot.upsert({ id_spot, ...vazia, ...campos }, { transaction })
    await SpotCategoria.destroy({ where: { id_spot }, transaction })
    await SpotCategoria.bulkCreate(
      ids.map((categoria_id) => ({ id_spot, categoria_id })),
      { transaction },
    )
  })
  logger.info({ evento: 'regras_spot_definidas', id_spot, por: idAdmin })
  return obterDoSpot(id)
}

export async function removerDoSpot(id, idAdmin) {
  const { id_spot } = await spotService.obter(id)
  await sequelize.transaction(async (transaction) => {
    await RegraSpot.destroy({ where: { id_spot }, transaction })
    await SpotCategoria.destroy({ where: { id_spot }, transaction })
  })
  logger.info({ evento: 'regras_spot_removidas', id_spot, por: idAdmin })
}

// Contrato interno: tudo o que o bookings e o inspections precisam, numa só chamada.
export async function contratoInterno(id) {
  const spot = await spotService.obter(id)
  const [regras] = await efetivasDe([spot.id_spot])
  const { localizacao, ativo, abertura, fecho } = spot
  return { ...regras, localizacao, ativo, abertura, fecho }
}
