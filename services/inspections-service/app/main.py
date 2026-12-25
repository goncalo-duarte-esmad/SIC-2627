import asyncio
from contextlib import asynccontextmanager, suppress

from fastapi import FastAPI

from app.clients import servicos
from app.core.config import LOG_LEVEL
from app.core.database import engine
from app.core.errors import register_error_handlers
from app.core.logging import CorrelationMiddleware, configure_logging
from app.core.mensageria import ciclo as ciclo_mensageria
from app.routes import fiscalizacoes, health, ocorrencias, penalizacoes, relatorios
from app.services import auditoria_service
from app.services.penalizacao_service import ciclo_pendentes

configure_logging(LOG_LEVEL)


@asynccontextmanager
async def lifespan(_: FastAPI):
    tarefas = [
        asyncio.create_task(ciclo_pendentes()),
        asyncio.create_task(ciclo_mensageria({"inspections.auditoria": auditoria_service.registar})),
    ]
    yield
    for tarefa in tarefas:
        tarefa.cancel()
        with suppress(asyncio.CancelledError):
            await tarefa
    await servicos.fechar()
    await engine.dispose()


app = FastAPI(
    title="SpotLight inspections-service",
    version="1.0.0",
    description="Fiscalizações, ocorrências, penalizações e relatórios.",
    docs_url="/api/fiscalizacoes/docs",
    openapi_url="/api/fiscalizacoes/openapi.json",
    redoc_url=None,
    lifespan=lifespan,
)
app.add_middleware(CorrelationMiddleware)
register_error_handlers(app)
for modulo in (health, fiscalizacoes, ocorrencias, penalizacoes, relatorios):
    app.include_router(modulo.router)

_openapi_original = app.openapi


def openapi() -> dict:
    """Os erros de validação saem com 400, como nos outros serviços, e não com o 422 do FastAPI."""
    spec = _openapi_original()
    for operacoes in spec["paths"].values():
        for operacao in operacoes.values():
            operacao["responses"].pop("422", None)
    for nome in ("HTTPValidationError", "ValidationError"):
        spec["components"]["schemas"].pop(nome, None)
    return spec


app.openapi = openapi
