import * as service from '../services/notificacao.service.js'

export async function listar(req, res) {
  const porLer = req.query.por_ler === 'true'
  res.json({ data: await service.listar(req.utilizador.id_artista, { porLer }) })
}

export async function marcar(req, res) {
  const { id_notificacao, lida } = await service.marcar(
    req.params.id,
    req.utilizador.id_artista,
    req.body,
  )
  res.json({ message: 'Notificação atualizada.', data: { id_notificacao, lida } })
}

export async function remover(req, res) {
  await service.remover(req.params.id, req.utilizador.id_artista)
  res.status(204).end()
}

export async function registarExterna(req, res) {
  const { criada, notificacao } = await service.registarExterna(req.body ?? {})
  res.status(criada ? 201 : 200).json({ data: notificacao })
}
