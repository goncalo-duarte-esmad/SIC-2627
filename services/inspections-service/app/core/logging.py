"""Logs em JSON e correlation ID, equivalentes a packages/common/src/logging.js."""

import json
import logging
import re
import socket
import sys
import time
import uuid
from contextvars import ContextVar
from datetime import datetime, timezone

from starlette.datastructures import Headers, MutableHeaders
from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Message, Receive, Scope, Send

correlation_id: ContextVar[str | None] = ContextVar("correlation_id", default=None)
_VALIDO = re.compile(r"[\w-]{8,64}", re.ASCII)
_NIVEIS = {"DEBUG": 20, "INFO": 30, "WARNING": 40, "ERROR": 50, "CRITICAL": 60}


class JsonFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        linha = {
            "level": _NIVEIS.get(record.levelname, 30),
            "time": datetime.now(timezone.utc).isoformat(timespec="milliseconds"),
            "service": "inspections-service",
            "instance": socket.gethostname(),
            "correlationId": correlation_id.get(),
            **getattr(record, "dados", {}),
            "msg": record.getMessage(),
        }
        if record.exc_info:
            linha["err"] = self.formatException(record.exc_info)
        return json.dumps({k: v for k, v in linha.items() if v is not None}, ensure_ascii=False)


def configure_logging(level: str) -> None:
    handler = logging.StreamHandler(sys.stdout)
    handler.setFormatter(JsonFormatter())
    logging.basicConfig(level=level, handlers=[handler], force=True)
    logging.getLogger("httpx").setLevel(logging.WARNING)


logger = logging.getLogger("pedidos")


class CorrelationMiddleware:
    """Aceita o ID do gateway (ou cria um), devolve-o e regista cada pedido."""

    def __init__(self, app: ASGIApp):
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            return await self.app(scope, receive, send)

        recebido = Headers(scope=scope).get("x-correlation-id", "")
        id_ = recebido if _VALIDO.fullmatch(recebido) else str(uuid.uuid4())
        token = correlation_id.set(id_)
        inicio, estado = time.perf_counter(), None

        async def enviar(message: Message) -> None:
            nonlocal estado
            if message["type"] == "http.response.start":
                estado = message["status"]
                MutableHeaders(scope=message)["X-Correlation-Id"] = id_
            await send(message)

        try:
            await self.app(scope, receive, enviar)
        except Exception:
            logger.exception("erro não tratado")
            if estado is not None:
                raise
            corpo = {
                "error": "Internal Server Error",
                "message": "Ocorreu um erro interno.",
                "details": None,
            }
            await JSONResponse(corpo, 500)(scope, receive, enviar)
        finally:
            if not scope["path"].startswith("/health"):
                nivel = logging.INFO if (estado or 500) < 400 else logging.WARNING
                if (estado or 500) >= 500:
                    nivel = logging.ERROR
                dados = {
                    "req": {"method": scope["method"], "url": scope["path"]},
                    "res": {"statusCode": estado},
                    "responseTime": round((time.perf_counter() - inicio) * 1000),
                }
                logger.log(nivel, "request completed", extra={"dados": dados})
            correlation_id.reset(token)


def evento(nome: str, **dados) -> None:
    """Regista uma ação de negócio."""
    logging.getLogger("negocio").info(nome, extra={"dados": {"evento": nome, **dados}})
