from fastapi import APIRouter, Response

from app.controllers import fiscalizacao_controller as controller
from app.core.security import Fiscal, FiscalOuAdmin
from app.models.enums import Resultado
from app.routes.comum import Sessao
from app.schemas.comum import Id, IdPath, Resposta, erros
from app.schemas.fiscalizacao import FiscalizacaoCriar, FiscalizacaoEditar, FiscalizacaoLida

router = APIRouter(
    prefix="/api/fiscalizacoes", tags=["Fiscalizações"], responses=erros(400, 401, 403)
)
Uma = Resposta[FiscalizacaoLida]


@router.post("", status_code=201, response_model=Uma, responses=erros(404))
async def verificar_artista(
    dados: FiscalizacaoCriar, fiscal: Fiscal, session: Sessao, response: Response
):
    """Confirma licença, reserva e limites do spot. Se um serviço falhar, fica inconclusivo."""
    return await controller.criar(session, fiscal, dados, response)


@router.get("", response_model=Resposta[list[FiscalizacaoLida]])
async def listar_fiscalizacoes(
    _: FiscalOuAdmin,
    session: Sessao,
    id_spot: Id | None = None,
    id_artista: Id | None = None,
    resultado: Resultado | None = None,
):
    return await controller.listar(session, id_spot, id_artista, resultado)


@router.get("/{id}", response_model=Uma, responses=erros(404))
async def obter_fiscalizacao(id: IdPath, _: FiscalOuAdmin, session: Sessao):
    return await controller.obter(session, id)


@router.patch("/{id}", response_model=Uma, responses=erros(404))
async def editar_observacoes(
    id: IdPath, dados: FiscalizacaoEditar, _: FiscalOuAdmin, session: Sessao
):
    """O resultado não pode ser alterado nem apagado, para garantir rastreabilidade."""
    return await controller.editar(session, id, dados)
