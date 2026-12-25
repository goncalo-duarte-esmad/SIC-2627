from fastapi import Response

from app.models.enums import EstadoPenalizacao
from app.schemas.comum import Resposta
from app.services import penalizacao_service as service

MENSAGENS = {
    EstadoPenalizacao.aplicada: "Penalização aplicada.",
    EstadoPenalizacao.pendente: "Penalização registada. A suspensão será aplicada em breve.",
    EstadoPenalizacao.falhada: "Penalização registada, mas o artista já não existe.",
}


async def criar(session, autor, dados, response: Response):
    data = await service.criar(session, autor, dados)
    # 202: ficou registada, mas a suspensão ainda não chegou ao auth-service.
    response.status_code = 202 if data.estado == EstadoPenalizacao.pendente else 201
    response.headers["Location"] = f"/api/penalizacoes/{data.id_penalizacao}"
    return Resposta(message=MENSAGENS[data.estado], data=data)


async def listar(session, utilizador, id_artista, estado):
    data = await service.listar(session, utilizador, id_artista, estado)
    return Resposta(message="Penalizações obtidas com sucesso.", data=data)


async def obter(session, utilizador, id_):
    data = await service.obter(session, utilizador, id_)
    return Resposta(message="Penalização obtida.", data=data)
