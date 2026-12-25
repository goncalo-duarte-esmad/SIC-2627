from datetime import date, datetime

from pydantic import BaseModel, Field, model_validator

from app.core.dates import agora
from app.models.enums import EstadoPenalizacao, TipoPenalizacao
from app.schemas.comum import Id, Lido, Texto


class PenalizacaoCriar(BaseModel):
    id_artista: Id = Field(examples=[1])
    tipo: TipoPenalizacao
    motivo: Texto(255) = Field(examples=["Atuação sem reserva."])
    suspensa_ate: date | None = Field(None, description="Último dia. Obrigatório na suspensão")
    id_ocorrencia: Id | None = None

    @model_validator(mode="after")
    def coerente(self):
        if self.tipo == TipoPenalizacao.suspensao:
            if self.suspensa_ate is None or self.suspensa_ate < agora().date():
                raise ValueError("Uma suspensão exige suspensa_ate, de hoje em diante.")
        elif self.suspensa_ate is not None:
            raise ValueError("Um aviso não tem suspensa_ate.")
        return self


class PenalizacaoLida(Lido):
    id_penalizacao: int
    id_artista: int
    id_ocorrencia: int | None
    id_utilizador: int
    tipo: TipoPenalizacao
    motivo: str
    suspensa_ate: date | None
    estado: EstadoPenalizacao
    criada_em: datetime
