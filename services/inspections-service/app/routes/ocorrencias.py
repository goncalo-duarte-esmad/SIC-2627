from fastapi import APIRouter, Response

from app.controllers import ocorrencia_controller as controller
from app.core.security import Admin, Autenticado, FiscalOuAdmin
from app.models.enums import EstadoOcorrencia
from app.routes.comum import Sessao
from app.schemas.comum import Id, IdPath, Resposta, erros
from app.schemas.ocorrencia import OcorrenciaCriar, OcorrenciaEditar, OcorrenciaLida

router = APIRouter(prefix="/api/ocorrencias", tags=["Ocorrências"], responses=erros(400, 401))
Uma = Resposta[OcorrenciaLida]


@router.post("", status_code=201, response_model=Uma, responses=erros(403, 404, 503))
async def registar_ocorrencia(
    dados: OcorrenciaCriar, autor: Autenticado, session: Sessao, response: Response
):
    """Qualquer conta autenticada pode participar. O autor é o do token."""
    return await controller.criar(session, autor, dados, response)


@router.get("", response_model=Resposta[list[OcorrenciaLida]])
async def listar_ocorrencias(
    utilizador: Autenticado,
    session: Sessao,
    estado: EstadoOcorrencia | None = None,
    id_spot: Id | None = None,
):
    """Fiscais e Autarquia veem todas; os restantes só as que registaram."""
    return await controller.listar(session, utilizador, estado, id_spot)


@router.get("/{id}", response_model=Uma, responses=erros(404))
async def obter_ocorrencia(id: IdPath, utilizador: Autenticado, session: Sessao):
    return await controller.obter(session, utilizador, id)


@router.patch("/{id}", response_model=Uma, responses=erros(403, 404))
async def editar_ocorrencia(
    id: IdPath, dados: OcorrenciaEditar, utilizador: FiscalOuAdmin, session: Sessao
):
    return await controller.editar(session, utilizador, id, dados)


@router.delete("/{id}", response_model=Resposta[None], responses=erros(403, 404))
async def remover_ocorrencia(id: IdPath, admin: Admin, session: Sessao):
    return await controller.remover(session, admin, id)
