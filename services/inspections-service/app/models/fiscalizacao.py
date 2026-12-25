from datetime import datetime

from sqlalchemy import JSON, Enum, String
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base
from app.models.enums import Resultado


class Fiscalizacao(Base):
    __tablename__ = "Fiscalizacao"

    id_fiscalizacao: Mapped[int] = mapped_column(primary_key=True)
    # Referências lógicas a outros serviços: não há foreign keys.
    id_spot: Mapped[int] = mapped_column(index=True)
    id_artista: Mapped[int] = mapped_column(index=True)
    id_fiscal: Mapped[int]
    id_reserva: Mapped[int | None]
    # Cópia do que foi observado: tem de continuar legível se os outros serviços mudarem.
    spot_local: Mapped[str | None] = mapped_column(String(255))
    nome_artista: Mapped[str | None] = mapped_column(String(255))
    data_hora: Mapped[datetime] = mapped_column(index=True)
    resultado: Mapped[Resultado] = mapped_column(
        Enum(Resultado, values_callable=lambda e: [m.value for m in e])
    )
    motivos: Mapped[list[str]] = mapped_column(JSON)
    ruido_db: Mapped[int | None]
    observacoes: Mapped[str | None] = mapped_column(String(500))
