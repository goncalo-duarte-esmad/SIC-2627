import * as service from '../services/regra.service.js'

export async function obterGlobal(_req, res) {
  res.json({ data: await service.obterGlobal() })
}

export async function atualizarGlobal(req, res) {
  const data = await service.atualizarGlobal(req.body, req.utilizador.sub)
  res.json({ message: 'Regras globais atualizadas.', data })
}

export async function obterDoSpot(req, res) {
  res.json({ data: await service.obterDoSpot(req.params.id) })
}

export async function definirDoSpot(req, res) {
  const data = await service.definirDoSpot(req.params.id, req.body, req.utilizador.sub)
  res.json({ message: 'Regras do spot definidas.', data })
}

export async function removerDoSpot(req, res) {
  await service.removerDoSpot(req.params.id, req.utilizador.sub)
  res.json({ message: 'O spot volta a seguir as regras globais.' })
}

export async function contratoInterno(req, res) {
  res.json({ data: await service.contratoInterno(req.params.id) })
}
