import * as service from '../services/categoria.service.js'

export async function listar(req, res) {
  res.json({ data: await service.listar({ incluirInativas: req.query.inativas === 'true' }) })
}

export async function obter(req, res) {
  res.json({ data: await service.obter(req.params.id) })
}

export async function criar(req, res) {
  const data = await service.criar(req.body)
  res
    .status(201)
    .location(`/api/categorias/${data.categoria_id}`)
    .json({ message: 'Categoria criada com sucesso!', data })
}

export async function atualizar(req, res) {
  const data = await service.atualizar(req.params.id, req.body)
  res.json({ message: 'Categoria atualizada com sucesso!', data })
}

export async function desativar(req, res) {
  const { nome_categoria } = await service.desativar(req.params.id)
  res.json({ message: `Categoria ${nome_categoria} desativada com sucesso!` })
}
