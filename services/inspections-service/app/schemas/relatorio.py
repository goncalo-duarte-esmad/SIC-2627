from datetime import date, datetime
from typing import Annotated

from fastapi import Depends, Query
from pydantic import BaseModel, ConfigDict

from app.core.errors import validation_error


class Periodo(BaseModel):
    de: date
    ate: date


def periodo(de: Annotated[date, Query()], ate: Annotated[date, Query()]) -> Periodo:
    if de > ate:
        raise validation_error({"de": ["Tem de ser anterior ou igual a ate."]})
    return Periodo(de=de, ate=ate)


PeriodoQuery = Annotated[Periodo, Depends(periodo)]


class RelatorioFiscalizacao(BaseModel):
    periodo: Periodo
    fiscalizacoes: dict[str, int]
    ocorrencias: dict[str, int]
    penalizacoes: dict[str, int]


class UtilizacaoSpot(BaseModel):
    id_spot: int
    spot_local: str | None
    reservas_ativas: int
    reservas_canceladas: int
    minutos_reservados: int
    ocorrencias: int


class RelatorioUtilizacao(BaseModel):
    periodo: Periodo
    spots: list[UtilizacaoSpot]


class EventoAuditoriaResposta(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id_evento: str
    tipo: str
    origem: str
    dados: dict
    correlation_id: str | None
    ocorrido_em: datetime
