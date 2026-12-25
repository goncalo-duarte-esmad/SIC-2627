"""Penalizações. A suspensão escreve em dois serviços: é uma saga com recuperação para a frente.

1. Grava-se a penalização como pendente.
2. Suspende-se a licença no auth-service (operação idempotente).
3. Se falhar, "aplicar_pendentes" repete até conseguir. Nunca se apaga a penalização.
"""

import asyncio
import logging
from datetime import timedelta

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.clients import servicos
from app.core import mensageria
from app.core.database import SessionLocal
from app.core.dates import agora
from app.core.errors import ApiError, not_found
from app.core.logging import evento
from app.core.security import Utilizador
from app.models import Ocorrencia, Penalizacao
from app.models.enums import EstadoPenalizacao, TipoPenalizacao
from app.schemas.penalizacao import PenalizacaoCriar

logger = logging.getLogger(__name__)

INTERVALO_S = 15
# Enquanto uma réplica trata uma penalização, as outras não lhe pegam durante este tempo.
RESERVA = timedelta(seconds=30)


async def criar(
    session: AsyncSession, autor: Utilizador, dados: PenalizacaoCriar
) -> Penalizacao:
    if dados.id_ocorrencia and await session.get(Ocorrencia, dados.id_ocorrencia) is None:
        raise not_found("Ocorrencia", dados.id_ocorrencia)

    momento = agora()
    suspensao = dados.tipo == TipoPenalizacao.suspensao
    penalizacao = Penalizacao(
        **dados.model_dump(),
        id_utilizador=autor.id,
        criada_em=momento,
        estado=EstadoPenalizacao.pendente if suspensao else EstadoPenalizacao.aplicada,
        proxima_tentativa=momento + RESERVA if suspensao else None,
    )
    session.add(penalizacao)
    if not suspensao:
        await _emitir_aplicada(session, penalizacao)
    await session.commit()
    evento(
        "penalizacao_criada",
        id_penalizacao=penalizacao.id_penalizacao,
        id_artista=penalizacao.id_artista,
        tipo=penalizacao.tipo,
        por=autor.id,
    )
    if suspensao:
        await _aplicar(session, penalizacao)
    else:
        await _notificar(penalizacao)
    return penalizacao


async def _aplicar(session: AsyncSession, penalizacao: Penalizacao) -> None:
    try:
        existe = await servicos.suspender_licenca(
            penalizacao.id_artista, penalizacao.suspensa_ate, penalizacao.id_penalizacao
        )
    except ApiError:
        return  # continua pendente; o processo periódico volta a tentar
    penalizacao.estado = EstadoPenalizacao.aplicada if existe else EstadoPenalizacao.falhada
    penalizacao.proxima_tentativa = None
    if existe:
        await _emitir_aplicada(session, penalizacao)
    await session.commit()
    evento(
        f"penalizacao_{penalizacao.estado}",
        id_penalizacao=penalizacao.id_penalizacao,
        id_artista=penalizacao.id_artista,
    )
    if existe:
        await _notificar(penalizacao)


async def _emitir_aplicada(session: AsyncSession, penalizacao: Penalizacao) -> None:
    await session.flush()  # atribui o id_penalizacao
    mensageria.emitir(
        session,
        "penalizacao.aplicada",
        id_penalizacao=penalizacao.id_penalizacao,
        id_artista=penalizacao.id_artista,
        tipo=penalizacao.tipo,
        motivo=penalizacao.motivo,
        suspensa_ate=penalizacao.suspensa_ate and penalizacao.suspensa_ate.isoformat(),
        por=penalizacao.id_utilizador,
    )


async def _notificar(penalizacao: Penalizacao) -> None:
    """A notificação é acessória: se falhar, a penalização mantém-se."""
    if mensageria.ativa():
        return  # o bookings-service notifica ao receber o evento, mesmo que agora esteja em baixo
    if penalizacao.tipo == TipoPenalizacao.suspensao:
        mensagem = f"Licença suspensa até {penalizacao.suspensa_ate}. {penalizacao.motivo}"
    else:
        mensagem = f"Recebeste um aviso. {penalizacao.motivo}"
    try:
        await servicos.notificar(
            penalizacao.id_artista,
            "penalizacao",
            mensagem,
            f"penalizacao:{penalizacao.id_penalizacao}",
        )
    except Exception:
        logger.warning("notificação da penalização não enviada", exc_info=True)


async def aplicar_pendentes() -> None:
    async with SessionLocal() as session:
        momento = agora()
        query = (
            select(Penalizacao)
            .where(
                Penalizacao.estado == EstadoPenalizacao.pendente,
                Penalizacao.proxima_tentativa <= momento,
            )
            .limit(5)
            .with_for_update(skip_locked=True)
        )
        pendentes = (await session.scalars(query)).all()
        for penalizacao in pendentes:
            penalizacao.proxima_tentativa = momento + RESERVA
        await session.commit()  # liberta os locks antes das chamadas pela rede
        for penalizacao in pendentes:
            await _aplicar(session, penalizacao)


async def ciclo_pendentes() -> None:
    while True:
        try:
            await aplicar_pendentes()
        except Exception:
            logger.exception("falha ao aplicar penalizações pendentes")
        await asyncio.sleep(INTERVALO_S)


async def listar(
    session: AsyncSession,
    utilizador: Utilizador,
    id_artista: int | None,
    estado: EstadoPenalizacao | None,
):
    if utilizador.role == "artista":
        id_artista = utilizador.id_artista  # um artista só vê as suas
    query = select(Penalizacao).order_by(Penalizacao.id_penalizacao.desc())
    if id_artista is not None:
        query = query.where(Penalizacao.id_artista == id_artista)
    if estado is not None:
        query = query.where(Penalizacao.estado == estado)
    return (await session.scalars(query)).all()


async def obter(session: AsyncSession, utilizador: Utilizador, id_: int) -> Penalizacao:
    penalizacao = await session.get(Penalizacao, id_)
    de_outro = (
        penalizacao is not None
        and utilizador.role == "artista"
        and penalizacao.id_artista != utilizador.id_artista
    )
    if penalizacao is None or de_outro:
        raise not_found("Penalizacao", id_)
    return penalizacao
