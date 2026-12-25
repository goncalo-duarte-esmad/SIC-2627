"""MySQL e RabbitMQ reais. Sem TEST_RABBITMQ_URL, é ignorado."""

import asyncio
import os
import uuid
from datetime import date, timedelta

import aio_pika
import pytest
from conftest import token
from sqlalchemy import func, select

URL = os.getenv("TEST_RABBITMQ_URL")
pytestmark = pytest.mark.skipif(not URL, reason="define TEST_RABBITMQ_URL")
hoje = date.today()
PERIODO = f"de={hoje - timedelta(1)}&ate={hoje + timedelta(1)}"


@pytest.fixture
def ligada(api, monkeypatch):
    from app.core import mensageria
    from app.services import auditoria_service

    monkeypatch.setattr(mensageria, "RABBITMQ_URL", URL)
    monkeypatch.setattr(mensageria, "INTERVALO_S", 0.1)
    consumidores = {"inspections.auditoria": auditoria_service.registar}
    futuro = api.portal.start_task_soon(mensageria.ciclo, consumidores)
    yield api
    futuro.cancel()


async def ate(condicao):
    for _ in range(100):
        if valor := await condicao():
            return valor
        await asyncio.sleep(0.1)
    raise AssertionError("não aconteceu em 10 s")


def test_fiscalizacao_fica_na_auditoria(ligada, outros):
    from app.core.database import SessionLocal
    from app.models import EventoAuditoria

    pedido = f"auditoria-{uuid.uuid4().hex[:12]}"
    r = ligada.post(
        "/api/fiscalizacoes",
        headers=token("fiscal") | {"X-Correlation-Id": pedido},
        json={"id_spot": 1, "id_artista": 1},
    )
    assert r.status_code == 201

    async def registado():
        async with SessionLocal() as session:
            query = select(EventoAuditoria).where(EventoAuditoria.correlation_id == pedido)
            return (await session.scalars(query)).first()

    ligada.portal.call(ate, registado)
    url = f"/api/relatorios/auditoria?{PERIODO}&tipo=fiscalizacao.registada"
    assert ligada.get(url, headers=token("fiscal")).status_code == 403
    eventos = ligada.get(url, headers=token("admin")).json()["data"]
    evento = next(e for e in eventos if e["correlation_id"] == pedido)
    assert evento["origem"] == "inspections-service"
    assert evento["dados"]["id_fiscalizacao"] == r.json()["data"]["id_fiscalizacao"]


def test_penalizacao_notifica_por_evento_e_nao_por_rest(ligada, outros):
    corpo = {"id_artista": 900002, "tipo": "aviso", "motivo": "Volume."}
    r = ligada.post("/api/penalizacoes", headers=token("fiscal"), json=corpo)
    assert r.status_code == 201
    assert not any(p.url.path.endswith("/notificacoes") for p in outros.pedidos)


def test_evento_repetido_fica_registado_uma_vez(ligada):
    from app.core.database import SessionLocal
    from app.models import EventoAuditoria
    from app.services import auditoria_service

    evento = {
        "id": str(uuid.uuid4()),
        "tipo": "reserva.criada",
        "origem": "bookings-service",
        "ocorrido_em": "2027-07-01T12:00:00.000Z",
        "dados": {"id_reserva": 1},
    }

    async def repetir():
        await auditoria_service.registar(evento)
        await auditoria_service.registar(evento)
        async with SessionLocal() as session:
            query = select(func.count()).where(EventoAuditoria.id_evento == evento["id"])
            registado = await session.get(EventoAuditoria, evento["id"])
            return await session.scalar(query), registado.ocorrido_em.isoformat()

    assert ligada.portal.call(repetir) == (1, "2027-07-01T13:00:00")  # hora de verão


def test_broker_em_baixo_nao_afeta_pedidos(api, outros, monkeypatch):
    from app.core import mensageria
    from app.core.database import SessionLocal
    from app.models import EventoPendente

    monkeypatch.setattr(mensageria, "RABBITMQ_URL", "amqp://localhost:1")
    r = api.post(
        "/api/fiscalizacoes", headers=token("fiscal"), json={"id_spot": 1, "id_artista": 1}
    )
    assert r.status_code == 201

    async def pendentes():
        async with SessionLocal() as session:
            return await session.scalar(select(func.count()).select_from(EventoPendente))

    assert api.portal.call(pendentes) >= 1  # à espera do broker
