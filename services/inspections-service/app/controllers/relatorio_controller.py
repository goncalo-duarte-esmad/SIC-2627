from app.schemas.comum import Resposta
from app.services import auditoria_service
from app.services import relatorio_service as service


async def fiscalizacao(session, periodo):
    data = await service.fiscalizacao(session, periodo)
    return Resposta(message="Relatório de fiscalização.", data=data)


async def utilizacao(session, periodo):
    data = await service.utilizacao(session, periodo)
    return Resposta(message="Relatório de utilização.", data=data)


async def auditoria(session, periodo, tipo, limite, salto):
    data = await auditoria_service.listar(session, periodo, tipo, limite, salto)
    return Resposta(message="Histórico de eventos.", data=data)
