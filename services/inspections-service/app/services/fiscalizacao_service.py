import asyncio

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.clients import servicos
from app.core import mensageria
from app.core.dates import agora
from app.core.errors import ApiError, not_found
from app.core.logging import evento
from app.core.security import Utilizador
from app.models import Fiscalizacao
from app.models.enums import Resultado
from app.schemas.fiscalizacao import FiscalizacaoCriar


def avaliar(
    licenca: dict | None, reserva: dict | None, spot: dict, ruido_db: int | None
) -> list[str]:
    """Motivos de irregularidade. Lista vazia: está tudo conforme."""
    motivos = []
    if licenca is None:
        motivos.append("artista_inexistente")
    elif not licenca["valida"]:
        motivos.append(licenca["motivo"])
    if reserva is None:
        motivos.append("sem_reserva_ativa")
    permitidas = spot["categorias_permitidas"]
    if licenca and permitidas and licenca["categoria_id"] not in permitidas:
        motivos.append("categoria_nao_permitida")
    if ruido_db is not None and ruido_db > spot["ruido_max_db"]:
        motivos.append("ruido_excessivo")
    return motivos


async def criar(
    session: AsyncSession, fiscal: Utilizador, dados: FiscalizacaoCriar
) -> Fiscalizacao:
    respostas = await asyncio.gather(
        servicos.obter_licenca(dados.id_artista),
        servicos.reserva_em_curso(dados.id_spot, dados.id_artista),
        servicos.obter_spot(dados.id_spot),
        return_exceptions=True,
    )
    for resposta in respostas:
        indisponivel = isinstance(resposta, ApiError) and resposta.status == 503
        if isinstance(resposta, BaseException) and not indisponivel:
            raise resposta
    licenca, reserva, spot = (None if isinstance(r, ApiError) else r for r in respostas)

    # Sem resposta de um serviço não se pode acusar o artista: fica inconclusivo.
    em_falta = [
        f"{nome}_indisponivel"
        for nome, resposta in zip(("auth", "bookings", "spots"), respostas, strict=True)
        if isinstance(resposta, ApiError)
    ]
    if em_falta:
        resultado, motivos = Resultado.inconclusivo, em_falta
    elif spot is None:
        raise not_found("Spot", dados.id_spot)
    else:
        motivos = avaliar(licenca, reserva, spot, dados.ruido_db)
        resultado = Resultado.irregular if motivos else Resultado.conforme

    fiscalizacao = Fiscalizacao(
        **dados.model_dump(),
        id_fiscal=fiscal.id,
        id_reserva=reserva["id_reserva"] if reserva else None,
        spot_local=spot["localizacao"] if spot else None,
        nome_artista=licenca["nome_utilizador"] if licenca else None,
        data_hora=agora(),
        resultado=resultado,
        motivos=motivos,
    )
    session.add(fiscalizacao)
    await session.flush()
    mensageria.emitir(
        session,
        "fiscalizacao.registada",
        id_fiscalizacao=fiscalizacao.id_fiscalizacao,
        id_spot=fiscalizacao.id_spot,
        id_artista=fiscalizacao.id_artista,
        resultado=resultado,
        motivos=motivos,
        por=fiscal.id,
    )
    await session.commit()
    evento(
        "fiscalizacao_registada",
        id_fiscalizacao=fiscalizacao.id_fiscalizacao,
        resultado=resultado,
        por=fiscal.id,
    )
    return fiscalizacao


async def listar(
    session: AsyncSession,
    id_spot: int | None,
    id_artista: int | None,
    resultado: Resultado | None,
):
    query = select(Fiscalizacao).order_by(Fiscalizacao.id_fiscalizacao.desc())
    if id_spot is not None:
        query = query.where(Fiscalizacao.id_spot == id_spot)
    if id_artista is not None:
        query = query.where(Fiscalizacao.id_artista == id_artista)
    if resultado is not None:
        query = query.where(Fiscalizacao.resultado == resultado)
    return (await session.scalars(query)).all()


async def obter(session: AsyncSession, id_: int) -> Fiscalizacao:
    fiscalizacao = await session.get(Fiscalizacao, id_)
    if fiscalizacao is None:
        raise not_found("Fiscalizacao", id_)
    return fiscalizacao


async def editar_observacoes(session: AsyncSession, id_: int, observacoes: str) -> Fiscalizacao:
    # O resultado não se altera: é o registo do que foi verificado naquele momento.
    fiscalizacao = await obter(session, id_)
    fiscalizacao.observacoes = observacoes
    await session.commit()
    return fiscalizacao
