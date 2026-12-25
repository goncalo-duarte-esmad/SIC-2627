import * as service from '../services/reserva.service.js'

const enviarLista = (res, data) => res.json({ message: 'Reservas obtidas com sucesso.', data })

export async function listar(req, res) {
  enviarLista(res, await service.listar(req.utilizador, req.query))
}

export async function listarMinhas(req, res) {
  const id_artista = String(req.utilizador.id_artista)
  enviarLista(res, await service.listar(req.utilizador, { ...req.query, id_artista }))
}

export async function listarDoArtista(req, res) {
  const { id_artista } = req.params
  enviarLista(res, await service.listar(req.utilizador, { ...req.query, id_artista }))
}

// Os clientes atuais filtram o dia com ?date=
export async function listarDoSpot(req, res) {
  const { date, data = date, estado } = req.query
  const filtros = { id_spot: req.params.id_spot, data, estado }
  enviarLista(res, await service.listar(req.utilizador, filtros))
}

export async function disponibilidade(req, res) {
  res.json({ data: await service.disponibilidade(req.query) })
}

export async function obter(req, res) {
  const data = await service.obter(req.params.id, req.utilizador)
  res.json({ message: 'Reserva obtida com sucesso.', data })
}

export async function criar(req, res) {
  const data = await service.criar(req.utilizador, req.body ?? {})
  res
    .status(201)
    .location(`/api/reservas/${data.id_reserva}`)
    .json({ message: 'Reserva criada com sucesso!', data })
}

export async function reagendar(req, res) {
  const data = await service.reagendar(req.params.id, req.utilizador, req.body)
  res.json({ message: 'Reserva atualizada com sucesso.', data })
}

export async function cancelar(req, res) {
  const data = await service.cancelar(req.params.id, req.utilizador, req.query.motivo)
  res.json({ message: 'Reserva cancelada com sucesso.', data })
}

export async function reservaEmCurso(req, res) {
  res.json({ data: await service.reservaEmCurso(req.query) })
}

export async function estatisticas(req, res) {
  res.json({ data: await service.estatisticas(req.query) })
}
