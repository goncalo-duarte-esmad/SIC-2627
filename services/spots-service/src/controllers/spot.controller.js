import * as service from '../services/spot.service.js'

export async function listar(req, res) {
  const incluirInativos = req.utilizador.role === 'admin' && req.query.inativos === 'true'
  res.json({ data: await service.listar({ incluirInativos }) })
}

export async function obter(req, res) {
  res.json({ message: 'Spot obtido com sucesso.', data: await service.obter(req.params.id) })
}

export async function criar(req, res) {
  const data = await service.criar(req.body, req.utilizador.sub)
  res
    .status(201)
    .location(`/api/spots/${data.id_spot}`)
    .json({ message: 'Spot criado com sucesso!', data })
}

export async function atualizar(req, res) {
  const data = await service.atualizar(req.params.id, req.body, req.utilizador.sub)
  res.json({ message: 'Spot atualizado com sucesso.', data })
}

export async function desativar(req, res) {
  const { localizacao } = await service.desativar(req.params.id, req.utilizador.sub)
  res.json({ message: `Spot em ${localizacao} desativado com sucesso.` })
}
