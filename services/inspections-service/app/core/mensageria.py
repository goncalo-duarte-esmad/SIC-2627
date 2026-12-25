"""Mensageria opcional (RabbitMQ), equivalente a packages/common/src/mensageria.js.

Só funciona com RABBITMQ_URL definido. O evento é gravado na mesma transação dos dados (outbox) e
enviado em segundo plano. Entrega "pelo menos uma vez": quem consome tem de ser idempotente.
"""

import asyncio
import json
import logging
import uuid
from collections.abc import Awaitable, Callable
from datetime import datetime, timezone

import aio_pika
from aio_pika.abc import AbstractExchange, AbstractIncomingMessage
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import RABBITMQ_URL
from app.core.database import SessionLocal
from app.core.errors import ApiError
from app.core.logging import correlation_id, evento
from app.models import EventoPendente

logger = logging.getLogger(__name__)

EXCHANGE = "spotlight.eventos"
ORIGEM = "inspections-service"
LOTE = 100
INTERVALO_S = 1
PAUSA_S = 5

Tratador = Callable[[dict], Awaitable[None]]


def ativa() -> bool:
    return bool(RABBITMQ_URL)


def emitir(session: AsyncSession, tipo: str, /, **dados) -> None:
    """Junta o evento à transação em curso. Sem broker configurado, não faz nada."""
    if not ativa():
        return
    session.add(
        EventoPendente(
            id_evento=str(uuid.uuid4()),
            tipo=tipo,
            dados=dados,
            correlation_id=correlation_id.get(),
            ocorrido_em=datetime.now(timezone.utc).replace(tzinfo=None),
        )
    )


async def publicar_pendentes(exchange: AbstractExchange) -> int:
    async with SessionLocal() as session:
        # READ COMMITTED evita gap locks, que bloqueariam outros pedidos à espera do broker.
        await session.connection(execution_options={"isolation_level": "READ COMMITTED"})
        query = (
            select(EventoPendente)
            .order_by(EventoPendente.seq)
            .limit(LOTE)
            .with_for_update(skip_locked=True)
        )
        pendentes = (await session.scalars(query)).all()
        for pendente in pendentes:
            corpo = {
                "id": pendente.id_evento,
                "tipo": pendente.tipo,
                "origem": ORIGEM,
                "ocorrido_em": pendente.ocorrido_em.isoformat(timespec="milliseconds") + "Z",
                "correlation_id": pendente.correlation_id,
                "dados": pendente.dados,
            }
            mensagem = aio_pika.Message(
                json.dumps(corpo, ensure_ascii=False).encode(),
                content_type="application/json",
                delivery_mode=aio_pika.DeliveryMode.PERSISTENT,
                message_id=pendente.id_evento,
            )
            await exchange.publish(mensagem, routing_key=pendente.tipo, timeout=5)
        if pendentes:  # só se apagam depois de o broker confirmar
            seqs = [p.seq for p in pendentes]
            await session.execute(delete(EventoPendente).where(EventoPendente.seq.in_(seqs)))
        await session.commit()
        return len(pendentes)


async def tratar(tratador: Tratador, mensagem: AbstractIncomingMessage) -> None:
    try:
        recebido = json.loads(mensagem.body)
        contexto = {"tipo": recebido["tipo"], "id_evento": recebido["id"]}
        recebido["dados"]
    except (ValueError, KeyError, TypeError):
        logger.exception("mensagem inválida")
        await mensagem.reject(requeue=False)  # segue para a fila spotlight.falhados
        return

    token = correlation_id.set(recebido.get("correlation_id"))
    try:
        await tratador(recebido)
    except Exception as erro:
        definitivo = isinstance(erro, ApiError) and 400 <= erro.status < 500
        logger.exception("evento falhou", extra={"dados": contexto | {"definitivo": definitivo}})
        if not definitivo:
            await asyncio.sleep(PAUSA_S)  # ex.: base de dados em baixo
        await mensagem.reject(requeue=not definitivo)
    else:
        await mensagem.ack()
        evento("evento_processado", **contexto)
    finally:
        correlation_id.reset(token)


async def _sessao(consumidores: dict[str, Tratador]) -> None:
    async with await aio_pika.connect(RABBITMQ_URL, timeout=5) as ligacao:
        saida = await ligacao.channel(publisher_confirms=True)
        exchange = await saida.get_exchange(EXCHANGE)
        entrada = await ligacao.channel()
        await entrada.set_qos(prefetch_count=10)
        for nome, tratador in consumidores.items():
            fila = await entrada.get_queue(nome)

            async def receber(mensagem, tratador=tratador):
                await tratar(tratador, mensagem)

            await fila.consume(receber)
        logger.info("mensageria ligada")
        while not (ligacao.is_closed or saida.is_closed or entrada.is_closed):
            if await publicar_pendentes(exchange) < LOTE:
                await asyncio.sleep(INTERVALO_S)
    raise ConnectionError("ligação ao broker perdida")


async def ciclo(consumidores: dict[str, Tratador]) -> None:
    """Volta a ligar sempre que for preciso. Uma falha do broker nunca afeta os pedidos HTTP."""
    if not ativa():
        logger.info("mensageria desligada: RABBITMQ_URL não definido")
        return
    while True:
        try:
            await _sessao(consumidores)
        except Exception as erro:
            dados = {"erro": f"{type(erro).__name__}: {erro}"}
            logger.warning("mensageria indisponível, nova tentativa", extra={"dados": dados})
        await asyncio.sleep(2)
