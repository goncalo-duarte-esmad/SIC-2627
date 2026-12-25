"""Unitários: sem base de dados nem broker."""

import asyncio
import json
from unittest.mock import AsyncMock

import pytest

from app.core import mensageria
from app.core.errors import ApiError, validation_error
from app.core.logging import correlation_id
from app.services import auditoria_service
from app.services.fiscalizacao_service import avaliar

LICENCA = {"valida": True, "motivo": None, "categoria_id": 1}
SUSPENSA = {"valida": False, "motivo": "licenca_suspensa", "categoria_id": 1}
RESERVA = {"id_reserva": 7}
SPOT = {"ruido_max_db": 70, "categorias_permitidas": []}


@pytest.mark.parametrize(
    ("licenca", "reserva", "spot", "ruido", "motivos"),
    [
        (LICENCA, RESERVA, SPOT, None, []),
        (LICENCA, RESERVA, SPOT, 70, []),  # o limite é permitido
        (LICENCA, RESERVA, SPOT, 71, ["ruido_excessivo"]),
        (None, RESERVA, SPOT, None, ["artista_inexistente"]),
        (LICENCA, None, SPOT, None, ["sem_reserva_ativa"]),
        (SUSPENSA, RESERVA, SPOT, None, ["licenca_suspensa"]),
        (LICENCA, RESERVA, SPOT | {"categorias_permitidas": [2]}, None, ["categoria_nao_permitida"]),
        (SUSPENSA, None, SPOT, 90, ["licenca_suspensa", "sem_reserva_ativa", "ruido_excessivo"]),
    ],
)
def test_avaliar(licenca, reserva, spot, ruido, motivos):
    assert avaliar(licenca, reserva, spot, ruido) == motivos


EVENTO = {"id": "e1", "tipo": "reserva.criada", "correlation_id": "pedido-123", "dados": {}}


def tratar(tratador, corpo: bytes) -> AsyncMock:
    mensagem = AsyncMock(body=corpo)
    asyncio.run(mensageria.tratar(tratador, mensagem))
    return mensagem


def test_consumir_confirma_e_mantem_correlation_id():
    ids = []

    async def tratador(_):
        ids.append(correlation_id.get())

    mensagem = tratar(tratador, json.dumps(EVENTO).encode())
    assert ids == ["pedido-123"]
    mensagem.ack.assert_awaited_once()


@pytest.mark.parametrize(
    ("erro", "requeue"), [(RuntimeError("BD em baixo"), True), (validation_error({}), False)]
)
def test_consumir_distingue_erros(monkeypatch, erro, requeue):
    monkeypatch.setattr(mensageria, "PAUSA_S", 0)
    mensagem = tratar(AsyncMock(side_effect=erro), json.dumps(EVENTO).encode())
    mensagem.reject.assert_awaited_once_with(requeue=requeue)
    mensagem.ack.assert_not_awaited()


@pytest.mark.parametrize("corpo", [b"{lixo", b"[]", b'{"id": "e1"}'])
def test_mensagem_invalida_vai_para_falhados(corpo):
    tratador = AsyncMock()
    tratar(tratador, corpo).reject.assert_awaited_once_with(requeue=False)
    tratador.assert_not_awaited()


def test_auditoria_recusa_evento_incompleto():
    with pytest.raises(ApiError) as erro:
        asyncio.run(auditoria_service.registar(EVENTO))  # sem origem nem ocorrido_em
    assert erro.value.status == 400
