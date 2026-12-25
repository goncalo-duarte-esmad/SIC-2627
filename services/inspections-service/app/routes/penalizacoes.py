from typing import Annotated

from fastapi import APIRouter, Depends, Response

from app.controllers import penalizacao_controller as controller
from app.core.security import FiscalOuAdmin, Utilizador, requer
from app.models.enums import EstadoPenalizacao
from app.routes.comum import Sessao
from app.schemas.comum import Id, IdPath, Resposta, erros
from app.schemas.penalizacao import PenalizacaoCriar, PenalizacaoLida

router = APIRouter(
    prefix="/api/penalizacoes", tags=["Penalizações"], responses=erros(400, 401, 403)
)
Uma = Resposta[PenalizacaoLida]
Leitor = Annotated[Utilizador, Depends(requer("fiscal", "admin", "artista"))]


@router.post(
    "",
    status_code=201,
    response_model=Uma,
    responses={202: {"model": Uma, "description": "Suspensão por aplicar"}, **erros(404)},
)
async def penalizar(
    dados: PenalizacaoCriar, autor: FiscalOuAdmin, session: Sessao, response: Response
):
    """Aviso ou suspensão da licença. A Autarquia levanta suspensões no auth-service."""
    return await controller.criar(session, autor, dados, response)


@router.get("", response_model=Resposta[list[PenalizacaoLida]])
async def listar_penalizacoes(
    utilizador: Leitor,
    session: Sessao,
    id_artista: Id | None = None,
    estado: EstadoPenalizacao | None = None,
):
    """Um artista só vê as suas."""
    return await controller.listar(session, utilizador, id_artista, estado)


@router.get("/{id}", response_model=Uma, responses=erros(404))
async def obter_penalizacao(id: IdPath, utilizador: Leitor, session: Sessao):
    return await controller.obter(session, utilizador, id)
