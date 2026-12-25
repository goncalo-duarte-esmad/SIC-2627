from typing import Annotated

from fastapi import APIRouter, Query

from app.controllers import relatorio_controller as controller
from app.core.security import Admin, FiscalOuAdmin
from app.routes.comum import Sessao
from app.schemas.comum import Resposta, erros
from app.schemas.relatorio import (
    EventoAuditoriaResposta,
    PeriodoQuery,
    RelatorioFiscalizacao,
    RelatorioUtilizacao,
)

router = APIRouter(prefix="/api/relatorios", tags=["Relatórios"], responses=erros(400, 401, 403))


@router.get("/fiscalizacao", response_model=Resposta[RelatorioFiscalizacao])
async def relatorio_fiscalizacao(periodo: PeriodoQuery, _: FiscalOuAdmin, session: Sessao):
    """Totais de fiscalizações, ocorrências e penalizações."""
    return await controller.fiscalizacao(session, periodo)


@router.get("/utilizacao", response_model=Resposta[RelatorioUtilizacao], responses=erros(503))
async def relatorio_utilizacao(periodo: PeriodoQuery, _: Admin, session: Sessao):
    """Reservas e ocorrências por spot. Precisa do bookings-service."""
    return await controller.utilizacao(session, periodo)


@router.get("/auditoria", response_model=Resposta[list[EventoAuditoriaResposta]])
async def relatorio_auditoria(
    periodo: PeriodoQuery,
    _: Admin,
    session: Sessao,
    tipo: Annotated[str | None, Query(max_length=100, examples=["reserva.criada"])] = None,
    limite: Annotated[int, Query(ge=1, le=500)] = 100,
    salto: Annotated[int, Query(ge=0)] = 0,
):
    """Quem fez o quê, em todos os serviços. Só recebe dados com a mensageria ligada."""
    return await controller.auditoria(session, periodo, tipo, limite, salto)
