from datetime import date, time

from pydantic import BaseModel, Field, model_validator

from app.models.enums import EstadoOcorrencia
from app.schemas.comum import Id, Lido, Texto


class OcorrenciaCriar(BaseModel):
    """Campos desconhecidos são ignorados: os clientes atuais ainda enviam id_utilizador."""

    id_spot: Id = Field(examples=[1])
    descricao_ocorrencia: Texto(5000) = Field(examples=["Amplificação acima do permitido."])
    local_ocorrencia: Texto(255) | None = Field(None, description="Por omissão, o do spot")
    data_ocorrencia: date | None = Field(None, description="Por omissão, hoje")
    hora_ocorrencia: time | None = Field(None, description="Por omissão, agora")
    id_artista: Id | None = None
    id_fiscalizacao: Id | None = Field(None, description="Só para fiscais")


class OcorrenciaEditar(BaseModel):
    estado_ocorrencia: EstadoOcorrencia | None = None
    descricao_ocorrencia: Texto(5000) | None = None

    @model_validator(mode="after")
    def algum_campo(self):
        if self.estado_ocorrencia is None and self.descricao_ocorrencia is None:
            raise ValueError("Envia pelo menos um campo para atualizar.")
        return self


class OcorrenciaLida(Lido):
    id_ocorrencia: int
    data_ocorrencia: date
    hora_ocorrencia: time
    data_envio: date
    local_ocorrencia: str
    descricao_ocorrencia: str
    estado_ocorrencia: EstadoOcorrencia
    id_utilizador: int
    id_spot: int
    id_artista: int | None
    id_fiscalizacao: int | None
