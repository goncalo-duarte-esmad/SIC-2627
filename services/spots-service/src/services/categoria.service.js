import { conflictError, notFoundError } from '@spotlight/common'
import logger from '../config/logger.js'
import { Categoria } from '../models/index.js'
import { regrasCategoria, validar } from '../utils/validacao.js'

export const listar = ({ incluirInativas = false } = {}) =>
  Categoria.findAll({ where: incluirInativas ? {} : { ativa: true } })

export async function obter(id) {
  const categoria = await Categoria.findByPk(id)
  if (!categoria) throw notFoundError('Categoria', id)
  return categoria
}

async function garantirNomeUnico(nome_categoria, idAtual) {
  const existente = await Categoria.findOne({ where: { nome_categoria } })
  if (existente && existente.categoria_id !== idAtual) {
    throw conflictError('Já existe uma categoria com este nome.')
  }
}

export async function criar(dados) {
  const { nome_categoria } = validar(dados, regrasCategoria, { obrigatorios: ['nome_categoria'] })
  await garantirNomeUnico(nome_categoria)
  return Categoria.create({ nome_categoria })
}

export async function atualizar(id, dados) {
  const alteracoes = validar(dados, regrasCategoria)
  const categoria = await obter(id)
  if (alteracoes.nome_categoria) {
    await garantirNomeUnico(alteracoes.nome_categoria, categoria.categoria_id)
  }
  return categoria.update(alteracoes)
}

// Há artistas noutra base de dados que a referenciam: desativa-se em vez de apagar.
export async function desativar(id) {
  const categoria = await obter(id)
  await categoria.update({ ativa: false })
  logger.info({ evento: 'categoria_desativada', categoria_id: categoria.categoria_id })
  return categoria
}
