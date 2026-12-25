import { notFoundError, validationError } from '@spotlight/common'
import { Notificacao } from '../models/index.js'

export const registar = (dados, transaction) =>
  Notificacao.create({ ...dados, criada_em: new Date() }, { transaction })

// Usado pelo inspections-service. Com a mesma referência, devolve a notificação já existente.
export async function registarExterna(dados) {
  const { id_artista, tipo, mensagem, referencia } = dados
  const errors = {}
  if (!Number.isInteger(id_artista) || id_artista < 1) errors.id_artista = ['Obrigatório.']
  for (const [campo, max] of [['tipo', 50], ['mensagem', 500], ['referencia', 100]]) {
    const valor = dados[campo]
    if (typeof valor !== 'string' || !valor || valor.length > max) {
      errors[campo] = [`Obrigatório, até ${max} caracteres.`]
    }
  }
  if (Object.keys(errors).length > 0) throw validationError(errors)

  try {
    return { criada: true, notificacao: await registar({ id_artista, tipo, mensagem, referencia }) }
  } catch (error) {
    if (error.name !== 'SequelizeUniqueConstraintError') throw error
    return { criada: false, notificacao: await Notificacao.findOne({ where: { referencia } }) }
  }
}

export const listar = (id_artista, { porLer }) =>
  Notificacao.findAll({
    where: { id_artista, ...(porLer && { lida: false }) },
    attributes: { exclude: ['referencia'] },
    order: [['id_notificacao', 'DESC']],
  })

async function obterPropria(id, id_artista) {
  const notificacao = await Notificacao.findOne({ where: { id_notificacao: id, id_artista } })
  if (!notificacao) throw notFoundError('Notificacao', id)
  return notificacao
}

export async function marcar(id, id_artista, { lida }) {
  if (typeof lida !== 'boolean') throw validationError({ lida: ['Tem de ser true ou false.'] })
  return (await obterPropria(id, id_artista)).update({ lida })
}

export async function remover(id, id_artista) {
  await (await obterPropria(id, id_artista)).destroy()
}
