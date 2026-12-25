import * as service from '../services/artista.service.js'
import { generateToken } from '../utils/credenciais.js'

export async function criar(req, res) {
  const { conta, artista } = await service.criarPerfilArtista(req.utilizador.sub, req.body ?? {})
  res.status(201).json({
    message: 'Pedido de licença registado. Aguarda a aprovação da Autarquia.',
    data: {
      id_utilizador: conta.id_utilizador,
      nome_utilizador: conta.nome_utilizador,
      email: conta.email,
      id_artista: artista.id_artista,
      estado_licenca: artista.estado_licenca,
    },
    bearerToken: generateToken(conta), // o perfil mudou, o token anterior ficou desatualizado
  })
}

export async function listar(req, res) {
  res.json({ data: await service.listar(req.query) })
}

export async function top(_req, res) {
  res.json({ data: await service.top() })
}

export async function obter(req, res) {
  res.json({ data: await service.obter(req.params.id_artista) })
}

export async function atualizarMeu(req, res) {
  const data = await service.atualizar(req.utilizador.id_artista, req.body, { peloProprio: true })
  res.json({ message: 'Dados de artista atualizados com sucesso!', data })
}

export async function atualizar(req, res) {
  const data = await service.atualizar(req.params.id_artista, req.body, { peloProprio: false })
  res.json({ message: 'Dados de artista atualizados com sucesso!', data })
}

export async function decidirLicenca(req, res) {
  const data = await service.decidirLicenca(req.params.id_artista, req.body, req.utilizador.sub)
  res.json({ message: `Licença ${data.estado_licenca}.`, data })
}

export async function levantarSuspensao(req, res) {
  await service.levantarSuspensao(req.params.id_artista, req.utilizador.sub)
  res.json({ message: 'Suspensão levantada.' })
}

export async function remover(req, res) {
  const nome = await service.remover(req.params.id_artista, req.utilizador.sub)
  res.json({ message: `Artista ${nome} removido com sucesso!` })
}

export async function estadoLicenca(req, res) {
  res.json({ data: await service.estadoLicenca(req.params.id_artista, req.query.data) })
}

export async function suspender(req, res) {
  res.json({ data: await service.suspender(req.params.id_artista, req.body ?? {}) })
}
