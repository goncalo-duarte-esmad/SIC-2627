from fastapi import Response

from app.schemas.comum import Resposta
from app.services import ocorrencia_service as service


async def criar(session, autor, dados, response: Response):
    data = await service.criar(session, autor, dados)
    response.headers["Location"] = f"/api/ocorrencias/{data.id_ocorrencia}"
    return Resposta(message="Ocorrência registada com sucesso!", data=data)


async def listar(session, utilizador, estado, id_spot):
    data = await service.listar(session, utilizador, estado, id_spot)
    return Resposta(message="Ocorrências obtidas com sucesso.", data=data)


async def obter(session, utilizador, id_):
    data = await service.obter(session, utilizador, id_)
    return Resposta(message="Ocorrência obtida com sucesso.", data=data)


async def editar(session, utilizador, id_, dados):
    data = await service.editar(session, utilizador, id_, dados)
    return Resposta(message="Ocorrência atualizada com sucesso!", data=data)


async def remover(session, utilizador, id_):
    local = await service.remover(session, utilizador, id_)
    return Resposta(message=f"Ocorrência em {local} eliminada com sucesso.", data=None)
