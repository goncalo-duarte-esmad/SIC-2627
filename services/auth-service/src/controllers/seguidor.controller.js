import * as service from '../services/seguidor.service.js'

export async function listar(req, res) {
  res.json(await service.listar(req.utilizador, req.query))
}

export async function seguir(req, res) {
  await service.seguir(req.utilizador, req.body ?? {})
  res.status(201).json({ message: 'Passaste a seguir o artista com sucesso!' })
}

export async function deixarDeSeguir(req, res) {
  await service.deixarDeSeguir(req.utilizador, req.params.id_artista)
  res.json({ message: 'Deixaste de seguir o artista com sucesso!' })
}
