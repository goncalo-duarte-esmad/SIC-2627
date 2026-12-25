from fastapi import Response

from app.schemas.comum import Resposta
from app.services import fiscalizacao_service as service

MENSAGENS = {
    "conforme": "Artista com licença e reserva válidas.",
    "irregular": "Foram encontradas irregularidades.",
    "inconclusivo": "Não foi possível verificar tudo. Repete a fiscalização.",
}


async def criar(session, fiscal, dados, response: Response):
    data = await service.criar(session, fiscal, dados)
    response.headers["Location"] = f"/api/fiscalizacoes/{data.id_fiscalizacao}"
    return Resposta(message=MENSAGENS[data.resultado], data=data)


async def listar(session, id_spot, id_artista, resultado):
    data = await service.listar(session, id_spot, id_artista, resultado)
    return Resposta(message="Fiscalizações obtidas com sucesso.", data=data)


async def obter(session, id_):
    return Resposta(message="Fiscalização obtida.", data=await service.obter(session, id_))


async def editar(session, id_, dados):
    data = await service.editar_observacoes(session, id_, dados.observacoes)
    return Resposta(message="Observações atualizadas.", data=data)
