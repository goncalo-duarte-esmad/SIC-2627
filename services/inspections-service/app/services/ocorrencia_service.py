from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.clients import servicos
from app.core import mensageria
from app.core.dates import agora
from app.core.errors import forbidden, not_found, validation_error
from app.core.logging import evento
from app.core.security import Utilizador
from app.models import Fiscalizacao, Ocorrencia
from app.models.enums import EstadoOcorrencia
from app.schemas.ocorrencia import OcorrenciaCriar, OcorrenciaEditar

GESTORES = ("fiscal", "admin")


async def criar(session: AsyncSession, autor: Utilizador, dados: OcorrenciaCriar) -> Ocorrencia:
    momento = agora()
    if dados.data_ocorrencia and dados.data_ocorrencia > momento.date():
        raise validation_error({"data_ocorrencia": ["Não pode ser no futuro."]})

    valores = dados.model_dump()
    if dados.id_fiscalizacao is not None:
        if autor.role != "fiscal":
            raise forbidden("Só um fiscal pode associar uma ocorrência a uma fiscalização.")
        fiscalizacao = await session.get(Fiscalizacao, dados.id_fiscalizacao)
        if fiscalizacao is None:
            raise not_found("Fiscalizacao", dados.id_fiscalizacao)
        if fiscalizacao.id_spot != dados.id_spot:
            raise validation_error({"id_spot": ["Não é o spot da fiscalização indicada."]})
        valores["id_artista"] = fiscalizacao.id_artista

    spot = await servicos.obter_spot(dados.id_spot)
    if spot is None:
        raise not_found("Spot", dados.id_spot)

    valores["local_ocorrencia"] = dados.local_ocorrencia or spot["localizacao"]
    valores["data_ocorrencia"] = dados.data_ocorrencia or momento.date()
    valores["hora_ocorrencia"] = dados.hora_ocorrencia or momento.time()
    ocorrencia = Ocorrencia(
        **valores,
        data_envio=momento.date(),
        estado_ocorrencia=EstadoOcorrencia.pendente,
        id_utilizador=autor.id,  # sempre do token, nunca do pedido
    )
    session.add(ocorrencia)
    await session.flush()
    mensageria.emitir(
        session,
        "ocorrencia.registada",
        id_ocorrencia=ocorrencia.id_ocorrencia,
        id_spot=ocorrencia.id_spot,
        id_artista=ocorrencia.id_artista,
        por=autor.id,
    )
    await session.commit()
    evento("ocorrencia_registada", id_ocorrencia=ocorrencia.id_ocorrencia, por=autor.id)
    return ocorrencia


async def listar(
    session: AsyncSession,
    utilizador: Utilizador,
    estado: EstadoOcorrencia | None,
    id_spot: int | None,
):
    query = select(Ocorrencia).order_by(Ocorrencia.id_ocorrencia.desc())
    if utilizador.role not in GESTORES:
        query = query.where(Ocorrencia.id_utilizador == utilizador.id)
    if estado is not None:
        query = query.where(Ocorrencia.estado_ocorrencia == estado)
    if id_spot is not None:
        query = query.where(Ocorrencia.id_spot == id_spot)
    return (await session.scalars(query)).all()


async def obter(session: AsyncSession, utilizador: Utilizador, id_: int) -> Ocorrencia:
    ocorrencia = await session.get(Ocorrencia, id_)
    visivel = ocorrencia and (
        utilizador.role in GESTORES or ocorrencia.id_utilizador == utilizador.id
    )
    if not visivel:
        raise not_found("Ocorrencia", id_)
    return ocorrencia


async def editar(
    session: AsyncSession, utilizador: Utilizador, id_: int, dados: OcorrenciaEditar
) -> Ocorrencia:
    ocorrencia = await obter(session, utilizador, id_)
    for campo, valor in dados.model_dump(exclude_none=True).items():
        setattr(ocorrencia, campo, valor)
    await session.commit()
    evento(
        "ocorrencia_alterada",
        id_ocorrencia=id_,
        estado=ocorrencia.estado_ocorrencia,
        por=utilizador.id,
    )
    return ocorrencia


async def remover(session: AsyncSession, utilizador: Utilizador, id_: int) -> str:
    ocorrencia = await obter(session, utilizador, id_)
    await session.delete(ocorrencia)
    await session.commit()
    evento("ocorrencia_removida", id_ocorrencia=id_, por=utilizador.id)
    return ocorrencia.local_ocorrencia
