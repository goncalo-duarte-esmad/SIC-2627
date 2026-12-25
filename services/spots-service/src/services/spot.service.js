import { conflictError, notFoundError, paraMinutos, validationError } from '@spotlight/common'
import logger from '../config/logger.js'
import { Spot } from '../models/index.js'
import { regraAtivo, regrasSpot, validar } from '../utils/validacao.js'

export const listar = ({ incluirInativos = false } = {}) =>
  Spot.findAll({ where: incluirInativos ? {} : { ativo: true } })

export async function obter(id) {
  const spot = await Spot.findByPk(id)
  if (!spot) throw notFoundError('Spot', id)
  return spot
}

function garantirHorario({ abertura, fecho }) {
  if (paraMinutos(abertura) >= paraMinutos(fecho)) {
    throw validationError({ abertura: ['Tem de ser antes de fecho.'] })
  }
}

// O índice UNIQUE (latitude, longitude) é a garantia final; isto dá uma mensagem útil.
async function garantirCoordenadas({ latitude, longitude }, idAtual) {
  const existente = await Spot.findOne({
    where: { latitude: latitude.toFixed(5), longitude: longitude.toFixed(5) },
  })
  if (existente && existente.id_spot !== idAtual) {
    throw conflictError(
      `Já existe um Spot com esta latitude e longitude (ID ${existente.id_spot}` +
        `${existente.ativo ? '' : ', inativo'}).`,
    )
  }
}

export async function criar(dados, idAdmin) {
  const novo = validar(dados, regrasSpot, { obrigatorios: Object.keys(regrasSpot) })
  garantirHorario(novo)
  await garantirCoordenadas(novo)
  const spot = await Spot.create(novo)
  logger.info({ evento: 'spot_criado', id_spot: spot.id_spot, por: idAdmin })
  return obter(spot.id_spot)
}

export async function atualizar(id, dados, idAdmin) {
  if (dados.id_spot !== undefined) {
    throw validationError({ id_spot: ['Não é permitido alterar o ID de um spot.'] })
  }
  const alteracoes = validar(dados, { ...regrasSpot, ...regraAtivo })
  const spot = await obter(id)
  const final = { ...spot.toJSON(), ...alteracoes }
  garantirHorario(final)
  await garantirCoordenadas(final, spot.id_spot)
  await spot.update(alteracoes)
  logger.info({ evento: 'spot_alterado', id_spot: spot.id_spot, por: idAdmin })
  return obter(id)
}

// As reservas e ocorrências noutros serviços continuam a referir o spot: desativa-se.
export async function desativar(id, idAdmin) {
  const spot = await obter(id)
  await spot.update({ ativo: false })
  logger.info({ evento: 'spot_desativado', id_spot: spot.id_spot, por: idAdmin })
  return spot
}
