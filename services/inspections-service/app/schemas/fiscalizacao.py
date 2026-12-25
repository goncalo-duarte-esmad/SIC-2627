from datetime import datetime

from pydantic import BaseModel, Field

from app.models.enums import Resultado
from app.schemas.comum import Id, Lido, Texto


class FiscalizacaoCriar(BaseModel):
    id_spot: Id = Field(examples=[1])
    id_artista: Id = Field(examples=[1])
    ruido_db: int | None = Field(None, ge=0, le=200, description="Ruído medido no local")
    observacoes: Texto(500) | None = None


class FiscalizacaoEditar(BaseModel):
    observacoes: Texto(500)


class FiscalizacaoLida(Lido):
    id_fiscalizacao: int
    id_spot: int
    id_artista: int
    id_fiscal: int
    id_reserva: int | None
    spot_local: str | None
    nome_artista: str | None
    data_hora: datetime
    resultado: Resultado
    motivos: list[str]
    ruido_db: int | None
    observacoes: str | None
