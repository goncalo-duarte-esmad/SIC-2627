"""Validação do JWT, equivalente a packages/common/src/auth.js."""

from dataclasses import dataclass
from typing import Annotated

import jwt
from fastapi import Depends
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.core.config import JWT_PUBLIC_KEY
from app.core.errors import forbidden, unauthorized


@dataclass(frozen=True)
class Utilizador:
    id: int
    role: str
    id_artista: int | None


_bearer = HTTPBearer(auto_error=False, bearerFormat="JWT")


def get_utilizador(
    credenciais: Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer)],
) -> Utilizador:
    if credenciais is None:
        raise unauthorized("Acesso negado. Token não fornecido.")
    try:
        claims = jwt.decode(
            credenciais.credentials,
            JWT_PUBLIC_KEY,
            algorithms=["RS256"],
            issuer="spotlight-auth",
            audience="spotlight",
            options={"require": ["exp", "sub"]},
        )
    except jwt.ExpiredSignatureError:
        raise unauthorized("O token expirou. Faz login novamente.") from None
    except jwt.InvalidTokenError:
        raise unauthorized("Token inválido.") from None
    return Utilizador(int(claims["sub"]), claims.get("role", ""), claims.get("id_artista"))


def requer(*roles: str):
    def verificar(utilizador: Annotated[Utilizador, Depends(get_utilizador)]) -> Utilizador:
        if utilizador.role not in roles:
            raise forbidden(f"Acesso proibido. Perfis autorizados: {', '.join(roles)}.")
        return utilizador

    return verificar


Autenticado = Annotated[Utilizador, Depends(get_utilizador)]
Fiscal = Annotated[Utilizador, Depends(requer("fiscal"))]
FiscalOuAdmin = Annotated[Utilizador, Depends(requer("fiscal", "admin"))]
Admin = Annotated[Utilizador, Depends(requer("admin"))]
