from datetime import date, datetime

from sqlalchemy import Enum, ForeignKey, String
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base
from app.models.enums import EstadoPenalizacao, TipoPenalizacao


class Penalizacao(Base):
    __tablename__ = "Penalizacao"

    id_penalizacao: Mapped[int] = mapped_column(primary_key=True)
    id_artista: Mapped[int] = mapped_column(index=True)
    id_ocorrencia: Mapped[int | None] = mapped_column(
        ForeignKey("Ocorrencia.id_ocorrencia", ondelete="SET NULL")
    )
    id_utilizador: Mapped[int]
    tipo: Mapped[TipoPenalizacao] = mapped_column(Enum(TipoPenalizacao))
    motivo: Mapped[str] = mapped_column(String(255))
    suspensa_ate: Mapped[date | None]
    estado: Mapped[EstadoPenalizacao] = mapped_column(Enum(EstadoPenalizacao), index=True)
    criada_em: Mapped[datetime]
    # Quando o processo periódico pode voltar a tentar aplicar a suspensão.
    proxima_tentativa: Mapped[datetime | None]
