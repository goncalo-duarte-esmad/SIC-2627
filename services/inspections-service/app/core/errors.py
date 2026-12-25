"""Mesmo formato de erro dos serviços Node.js: { error, message, details }."""

import logging

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from sqlalchemy.exc import OperationalError
from starlette.exceptions import HTTPException

logger = logging.getLogger(__name__)

# Códigos do MySQL: não foi possível ligar, ligação perdida
LIGACAO_PERDIDA = {2003, 2006, 2013}


class ApiError(Exception):
    def __init__(self, status: int, message: str, details: dict[str, list[str]] | None = None):
        super().__init__(message)
        self.status = status
        self.message = message
        self.details = details


def validation_error(details: dict[str, list[str]]) -> ApiError:
    return ApiError(400, "Validation failed", details)


def unauthorized(message: str) -> ApiError:
    return ApiError(401, message, {"authentication": [message]})


def forbidden(message: str) -> ApiError:
    return ApiError(403, message, {"authorization": [message]})


def not_found(recurso: str, id_: int) -> ApiError:
    mensagem = f"O recurso {recurso} com o ID {id_} não foi encontrado."
    return ApiError(404, "Resource not found", {recurso.lower(): [mensagem]})


def service_unavailable(servico: str) -> ApiError:
    mensagem = "Serviço temporariamente indisponível. Tenta novamente."
    return ApiError(503, "Service unavailable", {servico: [mensagem]})


def _resposta(status: int, message: str, details=None) -> JSONResponse:
    return JSONResponse({"error": message, "message": message, "details": details}, status)


def register_error_handlers(app: FastAPI) -> None:
    @app.exception_handler(ApiError)
    async def api_error(_: Request, exc: ApiError):
        return _resposta(exc.status, exc.message, exc.details)

    @app.exception_handler(OperationalError)
    async def database_error(_: Request, exc: OperationalError):
        if exc.orig is None or exc.orig.args[0] not in LIGACAO_PERDIDA:
            raise exc
        logger.error("base de dados indisponível", exc_info=exc)
        erro = service_unavailable("base_de_dados")
        return _resposta(erro.status, erro.message, erro.details)

    @app.exception_handler(RequestValidationError)
    async def request_validation(_: Request, exc: RequestValidationError):
        details: dict[str, list[str]] = {}
        for erro in exc.errors():
            campo = str(erro["loc"][-1])
            details.setdefault(campo, []).append(erro["msg"])
        return _resposta(400, "Validation failed", details)

    @app.exception_handler(HTTPException)
    async def http_error(_: Request, exc: HTTPException):
        message = "Endpoint não encontrado" if exc.status_code == 404 else str(exc.detail)
        return _resposta(exc.status_code, message)
