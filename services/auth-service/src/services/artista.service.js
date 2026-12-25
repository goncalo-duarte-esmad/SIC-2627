import { col, fn, literal } from 'sequelize'
import {
  conflictError,
  dataValida,
  forbiddenError,
  hojeEmPortugal,
  notFoundError,
  validationError,
} from '@spotlight/common'
import { categoriaAtiva } from '../clients/spots.client.js'
import logger from '../config/logger.js'
import mensageria from '../config/mensageria.js'
import { ESTADOS_LICENCA } from '../models/artista.js'
import { Artista, Seguidor, Utilizador, sequelize } from '../models/index.js'
import { soData, validar } from '../utils/validacao.js'

// As rotas de artistas são públicas: não expõem dados de contacto.
export const DADOS_PUBLICOS = { exclude: ['password', 'email', 'numero_telemovel'] }
const CAMPOS_LICENCA = ['numero_licenca', 'validade_licenca', 'categoria_id']

const extrairLicenca = (dados) => ({
  numero_licenca: dados.numero_licenca,
  validade_licenca: soData(dados.validade_licenca),
  categoria_id: dados.categoria_id,
})

async function garantirCategoria(id) {
  if (!(await categoriaAtiva(id))) throw notFoundError('Categoria', id)
}

async function garantirLicencaUnica(numero_licenca, idAtual) {
  const existente = await Artista.findOne({ where: { numero_licenca } })
  if (existente && existente.id_artista !== idAtual) {
    throw conflictError('O número de licença fornecido já está registado noutro artista.')
  }
}

export async function criarPerfilArtista(idUtilizador, dados, estado_licenca = 'pendente') {
  const licenca = extrairLicenca(dados)
  validar(licenca, CAMPOS_LICENCA)
  if (licenca.validade_licenca < hojeEmPortugal()) {
    throw validationError({ validade_licenca: ['A licença já expirou.'] })
  }
  // A chamada remota fica fora da transação para não prender locks à espera da rede.
  await garantirCategoria(licenca.categoria_id)
  await garantirLicencaUnica(licenca.numero_licenca)

  return sequelize.transaction(async (transaction) => {
    const conta = await Utilizador.findByPk(idUtilizador, { transaction, lock: true })
    if (!conta) throw notFoundError('Utilizador', idUtilizador)
    if (conta.tipo !== 'utilizador') {
      throw conflictError(`Uma conta do tipo ${conta.tipo} não pode ser registada como artista.`)
    }
    const artista = await Artista.create({ ...licenca, estado_licenca }, { transaction })
    await conta.update({ tipo: 'artista', id_artista: artista.id_artista }, { transaction })
    logger.info({ evento: 'licenca_criada', id_artista: artista.id_artista, estado_licenca })
    return { conta, artista }
  })
}

export function listar({ categoria_id, estado_licenca } = {}) {
  const where = {}
  if (categoria_id !== undefined) {
    validar({ categoria_id }, ['categoria_id'])
    where.categoria_id = categoria_id
  }
  if (estado_licenca !== undefined) {
    if (!ESTADOS_LICENCA.includes(estado_licenca)) {
      throw validationError({ estado_licenca: [`Valores: ${ESTADOS_LICENCA.join(', ')}.`] })
    }
    where.estado_licenca = estado_licenca
  }
  return Utilizador.findAll({
    where: { tipo: 'artista' },
    attributes: DADOS_PUBLICOS,
    include: [{ model: Artista, where, include: [Seguidor] }],
  })
}

export async function top() {
  const contagens = await Seguidor.findAll({
    attributes: ['id_artista', [fn('COUNT', col('id_utilizador')), 'followers']],
    group: ['id_artista'],
    order: [[literal('followers'), 'DESC']],
    limit: 3,
    raw: true,
  })
  const contas = await Utilizador.findAll({
    where: { id_artista: contagens.map((c) => c.id_artista) },
    attributes: ['id_artista', 'nome_utilizador'],
  })
  const nomes = new Map(contas.map((c) => [c.id_artista, c.nome_utilizador]))
  return contagens.map((c) => ({ name: nomes.get(c.id_artista), followers: Number(c.followers) }))
}

export async function obter(id_artista) {
  const conta = await Utilizador.findOne({
    where: { id_artista, tipo: 'artista' },
    attributes: DADOS_PUBLICOS,
    include: [Artista],
  })
  if (!conta) throw notFoundError('Artista', id_artista)
  return conta
}

// Se for o próprio artista a mudar o número ou a validade, a licença volta a precisar de aprovação.
export async function atualizar(id_artista, dados, { peloProprio }) {
  const artista = await Artista.findByPk(id_artista)
  if (!artista) throw notFoundError('Artista', id_artista)

  const alteracoes = Object.fromEntries(
    Object.entries(extrairLicenca(dados)).filter(([, valor]) => valor !== undefined),
  )
  if (Object.keys(alteracoes).length === 0) {
    throw validationError({ geral: [`Campos aceites: ${CAMPOS_LICENCA.join(', ')}.`] })
  }
  validar(alteracoes, [], CAMPOS_LICENCA)
  if (alteracoes.categoria_id !== undefined) await garantirCategoria(alteracoes.categoria_id)
  if (alteracoes.numero_licenca) await garantirLicencaUnica(alteracoes.numero_licenca, artista.id_artista)

  const mudouLicenca = ['numero_licenca', 'validade_licenca'].some(
    (campo) => alteracoes[campo] !== undefined && alteracoes[campo] !== artista[campo],
  )
  if (peloProprio && mudouLicenca) {
    if (artista.estado_licenca === 'revogada') {
      throw forbiddenError('A licença foi revogada. Contacta a Autarquia.')
    }
    alteracoes.estado_licenca = 'pendente'
  }
  await artista.update(alteracoes)
  logger.info({ evento: 'licenca_alterada', id_artista: artista.id_artista, peloProprio })
  return artista
}

export async function decidirLicenca(id_artista, { estado_licenca, motivo }, idAdmin) {
  if (!ESTADOS_LICENCA.includes(estado_licenca)) {
    throw validationError({ estado_licenca: [`Valores: ${ESTADOS_LICENCA.join(', ')}.`] })
  }
  if (['rejeitada', 'revogada'].includes(estado_licenca) && !motivo) {
    throw validationError({ motivo: ['O motivo é obrigatório ao rejeitar ou revogar.'] })
  }
  const artista = await Artista.findByPk(id_artista)
  if (!artista) throw notFoundError('Artista', id_artista)
  await sequelize.transaction(async (transaction) => {
    await artista.update({ estado_licenca, motivo_estado: motivo ?? null }, { transaction })
    await mensageria.emitir(
      'licenca.decidida',
      { id_artista: artista.id_artista, estado_licenca, motivo: motivo ?? null, por: idAdmin },
      transaction,
    )
  })
  logger.info({ evento: 'licenca_decidida', id_artista: artista.id_artista, estado_licenca, por: idAdmin })
  return artista
}

export async function levantarSuspensao(id_artista, idAdmin) {
  const artista = await Artista.findByPk(id_artista)
  if (!artista) throw notFoundError('Artista', id_artista)
  await artista.update({ suspensa_ate: null })
  logger.info({ evento: 'suspensao_levantada', id_artista: artista.id_artista, por: idAdmin })
}

export async function remover(id_artista, idAdmin) {
  return sequelize.transaction(async (transaction) => {
    const conta = await Utilizador.findOne({ where: { id_artista }, transaction, lock: true })
    if (!conta) throw notFoundError('Artista', id_artista)
    await conta.update({ tipo: 'utilizador', id_artista: null }, { transaction })
    await Artista.destroy({ where: { id_artista }, transaction })
    logger.info({ evento: 'artista_removido', id_artista: Number(id_artista), por: idAdmin })
    return conta.nome_utilizador
  })
}

// ---- Contrato interno (bookings-service e inspections-service) ----

// "data" é o dia da atuação: a licença tem de estar válida nesse dia, não só hoje.
export async function estadoLicenca(id_artista, data = hojeEmPortugal()) {
  if (!dataValida(data)) throw validationError({ data: ['Formato: AAAA-MM-DD.'] })
  const conta = await obter(id_artista)
  const { numero_licenca, validade_licenca, estado_licenca, suspensa_ate, categoria_id } =
    conta.Artistum

  let motivo = null
  if (estado_licenca !== 'aprovada') motivo = `licenca_${estado_licenca}`
  else if (suspensa_ate && suspensa_ate >= hojeEmPortugal()) motivo = 'licenca_suspensa'
  else if (validade_licenca < data) motivo = 'licenca_expirada'

  return {
    id_artista: Number(id_artista),
    id_utilizador: conta.id_utilizador,
    nome_utilizador: conta.nome_utilizador,
    numero_licenca,
    validade_licenca,
    categoria_id,
    suspensa_ate,
    valida: motivo === null,
    motivo,
  }
}

// Idempotente: repetir o pedido dá o mesmo resultado e nunca encurta uma suspensão.
export async function suspender(id_artista, { ate, id_penalizacao }) {
  if (!dataValida(ate)) throw validationError({ ate: ['Formato: AAAA-MM-DD.'] })
  return sequelize.transaction(async (transaction) => {
    const artista = await Artista.findByPk(id_artista, { transaction, lock: true })
    if (!artista) throw notFoundError('Artista', id_artista)
    if (!artista.suspensa_ate || artista.suspensa_ate < ate) {
      await artista.update({ suspensa_ate: ate }, { transaction })
    }
    logger.info({ evento: 'licenca_suspensa', id_artista: artista.id_artista, id_penalizacao, ate })
    return { id_artista: artista.id_artista, suspensa_ate: artista.suspensa_ate }
  })
}
