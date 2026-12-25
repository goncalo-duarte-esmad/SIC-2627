from typing import Annotated, Generic, TypeVar

from fastapi import Path
from pydantic import BaseModel, ConfigDict, Field, StringConstraints

T = TypeVar("T")

Id = Annotated[int, Field(ge=1, le=2_147_483_647)]
IdPath = Annotated[int, Path(ge=1, le=2_147_483_647)]


def Texto(maximo: int):
    return Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=1, max_length=maximo)
    ]


class Lido(BaseModel):
    model_config = ConfigDict(from_attributes=True)


class Resposta(BaseModel, Generic[T]):
    message: str
    data: T


class Erro(BaseModel):
    error: str
    message: str
    details: dict[str, list[str]] | None = None


def erros(*codigos: int) -> dict:
    return {c: {"model": Erro, "description": "Erro"} for c in codigos}
