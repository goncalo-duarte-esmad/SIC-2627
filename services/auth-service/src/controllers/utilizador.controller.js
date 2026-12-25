import * as service from '../services/utilizador.service.js'

export async function listar(req, res) {
  res.json({ data: await service.listar(req.query) })
}

export async function criarInterna(req, res) {
  const data = await service.criarContaInterna(req.body ?? {})
  res.status(201).json({ message: 'Conta criada com sucesso!', data })
}

export async function meuPerfil(req, res) {
  res.json({ data: await service.obter(req.utilizador.sub) })
}

export async function atualizarMeuPerfil(req, res) {
  const data = await service.atualizar(req.utilizador.sub, req.body)
  res.json({ message: 'Perfil atualizado com sucesso!', data })
}

export async function obter(req, res) {
  res.json({ data: await service.obter(req.params.id) })
}

export async function atualizar(req, res) {
  const data = await service.atualizar(req.params.id, req.body)
  res.json({ message: 'Conta atualizada com sucesso!', data })
}

export async function mudarTipo(req, res) {
  const data = await service.mudarTipo(req.params.id, req.body, req.utilizador.sub)
  res.json({ message: `Perfil alterado para ${data.tipo}.`, data })
}

export async function remover(req, res) {
  const email = await service.remover(req.params.id, req.utilizador.sub)
  res.json({ message: `Conta ${email} removida com sucesso!` })
}
