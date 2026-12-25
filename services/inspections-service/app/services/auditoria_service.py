from datetime import datetime

from sqlalchemy import select
from sqlalchemy.dialects.mysql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import SessionLocal
from app.core.dates import PORTUGAL
from app.core.errors import validation_error
from app.models import EventoAuditoria
from app.schemas.relatorio import Periodo
from app.services.relatorio_service import dias


async def registar(evento: dict) -> None:
    """Consumidor da fila inspections.auditoria. Repetir o mesmo evento não tem efeito."""
    try:
        valores = {
            "id_evento": evento["id"],
            "tipo": evento["tipo"],
            "origem": evento["origem"],
            "dados": evento["dados"],
            "correlation_id": evento.get("correlation_id"),
            "ocorrido_em": datetime.fromisoformat(evento["ocorrido_em"])
            .astimezone(PORTUGAL)
            .replace(tzinfo=None, microsecond=0),
        }
    except (KeyError, ValueError, TypeError) as erro:
        raise validation_error({"evento": [f"Formato inválido: {erro!r}"]}) from erro
    async with SessionLocal() as session:
        comando = insert(EventoAuditoria).values(valores)
        await session.execute(
            comando.on_duplicate_key_update(id_evento=comando.inserted.id_evento)
        )
        await session.commit()


async def listar(
    session: AsyncSession, p: Periodo, tipo: str | None, limite: int, salto: int
) -> list[EventoAuditoria]:
    query = (
        select(EventoAuditoria)
        .where(dias(EventoAuditoria.ocorrido_em, p))
        .order_by(EventoAuditoria.ocorrido_em.desc(), EventoAuditoria.id_evento)
        .limit(limite)
        .offset(salto)
    )
    if tipo is not None:
        query = query.where(EventoAuditoria.tipo == tipo)
    return (await session.scalars(query)).all()
