from datetime import datetime

from sqlalchemy import JSON, BigInteger, String
from sqlalchemy.dialects.mysql import DATETIME
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class EventoPendente(Base):
    """Outbox: eventos gravados com os dados de negócio, à espera de serem enviados ao broker."""

    __tablename__ = "EventoPendente"

    seq: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    id_evento: Mapped[str] = mapped_column(String(36))
    tipo: Mapped[str] = mapped_column(String(100))
    dados: Mapped[dict] = mapped_column(JSON)
    correlation_id: Mapped[str | None] = mapped_column(String(64))
    ocorrido_em: Mapped[datetime] = mapped_column(DATETIME(fsp=3))  # UTC, como nos outros serviços


class EventoAuditoria(Base):
    """Histórico do que aconteceu em todos os serviços, construído a partir dos eventos."""

    __tablename__ = "EventoAuditoria"

    # O ID vem de quem emitiu o evento: uma entrega repetida não cria um segundo registo.
    id_evento: Mapped[str] = mapped_column(String(36), primary_key=True)
    tipo: Mapped[str] = mapped_column(String(100), index=True)
    origem: Mapped[str] = mapped_column(String(50))
    dados: Mapped[dict] = mapped_column(JSON)
    correlation_id: Mapped[str | None] = mapped_column(String(64))
    ocorrido_em: Mapped[datetime] = mapped_column(index=True)  # hora de Portugal
