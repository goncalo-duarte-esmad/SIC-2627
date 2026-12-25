import { conflictError, forbiddenError, notFoundError, validationError } from '@spotlight/common'
import { Artista, Seguidor, Utilizador } from '../models/index.js'
import { DADOS_PUBLICOS } from './artista.service.js'

async function garantirArtista(id_artista) {
  if (!(await Artista.findByPk(id_artista))) throw notFoundError('Artista', id_artista)
}

const validarId = (campo, valor) => {
  if (!/^\d+$/.test(String(valor))) throw validationError({ [campo]: ['Tem de ser numérico.'] })
}

export async function seguir(utilizador, { id_utilizador, id_artista }) {
  validarId('id_artista', id_artista)
  // O cliente atual envia id_utilizador; só é aceite se for o do token.
  if (id_utilizador !== undefined && Number(id_utilizador) !== utilizador.sub) {
    throw forbiddenError('Não podes seguir artistas em nome de outro utilizador.')
  }
  if (Number(id_artista) === utilizador.id_artista) {
    throw validationError({ id_artista: ['Não podes seguir-te a ti próprio.'] })
  }
  await garantirArtista(id_artista)
  const chave = { id_utilizador: utilizador.sub, id_artista }
  if (await Seguidor.findOne({ where: chave })) throw conflictError('Já segues este artista.')
  await Seguidor.create({ ...chave, data_inicio: new Date() })
}

export async function deixarDeSeguir(utilizador, id_artista) {
  await garantirArtista(id_artista)
  const removidos = await Seguidor.destroy({ where: { id_utilizador: utilizador.sub, id_artista } })
  if (!removidos) throw conflictError('Não segues este artista.')
}

export async function listar(utilizador, { id_utilizador, id_artista }) {
  if (id_utilizador && id_artista) {
    throw validationError({ query: ['Envia só id_utilizador ou id_artista, não ambos.'] })
  }
  if (id_artista) {
    validarId('id_artista', id_artista)
    await garantirArtista(id_artista)
    const seguidores = await Utilizador.findAll({
      attributes: ['id_utilizador', 'nome_utilizador', 'tipo'],
      include: [{ model: Seguidor, where: { id_artista }, attributes: [] }],
    })
    return { total_seguidores: seguidores.length, data: seguidores }
  }

  const id = id_utilizador ?? utilizador.sub
  validarId('id_utilizador', id)
  if (!(await Utilizador.findByPk(id))) throw notFoundError('Utilizador', id)
  const seguindo = await Seguidor.findAll({ where: { id_utilizador: id } })
  const artistas = await Utilizador.findAll({
    where: { tipo: 'artista', id_artista: seguindo.map((s) => s.id_artista) },
    attributes: DADOS_PUBLICOS,
    include: [Artista],
  })
  return { data: artistas }
}
