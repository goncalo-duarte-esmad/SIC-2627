from datetime import date, time

from sqlalchemy import Enum, ForeignKey, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base
from app.models.enums import EstadoOcorrencia


class Ocorrencia(Base):
    """Mesmas colunas do projeto anterior, mais as ligações à fiscalização e ao artista."""

    __tablename__ = "Ocorrencia"

    id_ocorrencia: Mapped[int] = mapped_column(primary_key=True)
    data_ocorrencia: Mapped[date] = mapped_column(index=True)
    hora_ocorrencia: Mapped[time]
    data_envio: Mapped[date]
    local_ocorrencia: Mapped[str] = mapped_column(String(255))
    descricao_ocorrencia: Mapped[str] = mapped_column(Text)
    estado_ocorrencia: Mapped[EstadoOcorrencia] = mapped_column(
        Enum(EstadoOcorrencia, values_callable=lambda e: [m.value for m in e])
    )
    id_utilizador: Mapped[int] = mapped_column(index=True)
    id_spot: Mapped[int] = mapped_column(index=True)
    id_artista: Mapped[int | None]
    id_fiscalizacao: Mapped[int | None] = mapped_column(
        ForeignKey("Fiscalizacao.id_fiscalizacao")
    )
