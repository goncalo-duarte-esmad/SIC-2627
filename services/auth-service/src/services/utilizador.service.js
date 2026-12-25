import { Op } from 'sequelize'
import { conflictError, notFoundError, validationError } from '@spotlight/common'
import logger from '../config/logger.js'
import { Artista, Utilizador, sequelize } from '../models/index.js'
import { TIPOS } from '../models/utilizador.js'
import { hashPassword } from '../utils/credenciais.js'
import { validar } from '../utils/validacao.js'
import { criarPerfilArtista } from './artista.service.js'

const SEM_PASSWORD = { exclude: ['password'] }

const MENSAGENS_DUPLICADO = {
  email: 'Este email já está registado.',
  nome_utilizador: 'Este nome de utilizador já está em uso.',
  numero_telemovel: 'Este número de telemóvel já está associado a outra conta.',
}

// Mensagem por campo para o cliente; a garantia final são os índices UNIQUE.
async function garantirUnicos(dados, idAtual) {
  for (const [campo, mensagem] of Object.entries(MENSAGENS_DUPLICADO)) {
    if (!dados[campo]) continue
    const conta = await Utilizador.findOne({ where: { [campo]: String(dados[campo]) } })
    if (conta && conta.id_utilizador !== idAtual) throw conflictError(mensagem)
  }
}

export async function criarConta(dados, tipo = 'utilizador') {
  const { email, password, nome_utilizador } = dados
  const numero_telemovel = dados.numero_telemovel || undefined
  validar(
    { email, password, nome_utilizador, numero_telemovel },
    ['email', 'password', 'nome_utilizador'],
    ['numero_telemovel'],
  )
  await garantirUnicos({ email, nome_utilizador, numero_telemovel })

  const conta = await Utilizador.create({
    email,
    password: await hashPassword(password),
    nome_utilizador,
    numero_telemovel,
    tipo,
    data_registo: new Date(),
  })
  logger.info({ evento: 'conta_criada', id_utilizador: conta.id_utilizador, tipo }, 'conta criada')
  return { id_utilizador: conta.id_utilizador, nome_utilizador, email, tipo }
}

// Contas da Autarquia e de fiscais: só um administrador as pode criar (RF04).
export function criarContaInterna(dados) {
  if (!['fiscal', 'admin'].includes(dados.tipo)) {
    throw validationError({ tipo: ['O tipo tem de ser "fiscal" ou "admin".'] })
  }
  return criarConta(dados, dados.tipo)
}

export async function criarPrimeiroAdmin({ email, password }) {
  if (await Utilizador.count({ where: { tipo: 'admin' } })) return null
  return criarConta({ email, password, nome_utilizador: 'admin' }, 'admin')
}

export function listar({ nome, username, tipo }) {
  const where = {}
  const pesquisa = username || nome
  if (pesquisa) where.nome_utilizador = { [Op.like]: `%${pesquisa}%` }
  if (tipo) {
    if (!TIPOS.includes(tipo)) throw validationError({ tipo: [`Valores: ${TIPOS.join(', ')}.`] })
    where.tipo = tipo
  }
  return Utilizador.findAll({ where, attributes: SEM_PASSWORD })
}

export async function obter(id) {
  const conta = await Utilizador.findByPk(id, { attributes: SEM_PASSWORD, include: [Artista] })
  if (!conta) throw notFoundError('Utilizador', id)
  return conta
}

export async function atualizar(id, dados) {
  const conta = await Utilizador.findByPk(id)
  if (!conta) throw notFoundError('Utilizador', id)

  const alteracoes = {}
  if (dados.email && dados.email !== conta.email) alteracoes.email = dados.email
  if (dados.nome_utilizador && dados.nome_utilizador !== conta.nome_utilizador) {
    alteracoes.nome_utilizador = dados.nome_utilizador
  }
  if (dados.numero_telemovel !== undefined) {
    const novo = dados.numero_telemovel ? String(dados.numero_telemovel) : null // vazio remove
    if (novo !== conta.numero_telemovel) alteracoes.numero_telemovel = novo
  }
  if (dados.password) alteracoes.password = dados.password

  if (Object.keys(alteracoes).length === 0) {
    throw validationError({ geral: ['Nenhum dado novo foi fornecido.'] })
  }
  const paraValidar = { ...alteracoes }
  if (paraValidar.numero_telemovel === null) delete paraValidar.numero_telemovel
  validar(paraValidar, [], ['email', 'password', 'nome_utilizador', 'numero_telemovel'])
  await garantirUnicos(alteracoes, conta.id_utilizador)

  if (alteracoes.password) alteracoes.password = await hashPassword(alteracoes.password)
  await conta.update(alteracoes)
  const { email, nome_utilizador, numero_telemovel } = conta
  return { id_utilizador: conta.id_utilizador, email, nome_utilizador, numero_telemovel }
}

export async function remover(id, idAdmin) {
  if (Number(id) === idAdmin) throw conflictError('Não podes remover a tua própria conta.')
  return sequelize.transaction(async (transaction) => {
    const conta = await Utilizador.findByPk(id, { transaction, lock: true })
    if (!conta) throw notFoundError('Utilizador', id)
    await conta.destroy({ transaction })
    if (conta.id_artista) {
      await Artista.destroy({ where: { id_artista: conta.id_artista }, transaction })
    }
    logger.info({ evento: 'conta_removida', id_utilizador: conta.id_utilizador, por: idAdmin })
    return conta.email
  })
}

export async function mudarTipo(id, dados, idAdmin) {
  const { tipo } = dados
  if (!TIPOS.includes(tipo)) throw validationError({ tipo: [`Valores: ${TIPOS.join(', ')}.`] })
  if (Number(id) === idAdmin) throw conflictError('Não podes alterar o teu próprio perfil.')

  if (tipo === 'artista') {
    // A Autarquia está a atribuir a licença, por isso fica logo aprovada.
    await criarPerfilArtista(id, dados, 'aprovada')
  } else {
    await sequelize.transaction(async (transaction) => {
      const conta = await Utilizador.findByPk(id, { transaction, lock: true })
      if (!conta) throw notFoundError('Utilizador', id)
      if (conta.tipo === tipo) throw conflictError(`Esta conta já possui o cargo de ${tipo}.`)
      const { id_artista } = conta
      await conta.update({ tipo, id_artista: null }, { transaction })
      if (id_artista) await Artista.destroy({ where: { id_artista }, transaction })
    })
  }
  logger.info({ evento: 'tipo_alterado', id_utilizador: Number(id), tipo, por: idAdmin })
  return obter(id)
}
