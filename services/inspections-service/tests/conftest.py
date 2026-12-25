"""Configuração comum. Os testes de integração usam a fixture "api", que precisa de MySQL (TEST_DB_*)."""

import os
import subprocess
import sys
import time
from pathlib import Path

import httpx
import jwt
import pytest
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import rsa

RAIZ = Path(__file__).parent.parent
sys.path.insert(0, str(RAIZ))

chave = rsa.generate_private_key(public_exponent=65537, key_size=2048)
publica = chave.public_key().public_bytes(
    serialization.Encoding.PEM, serialization.PublicFormat.SubjectPublicKeyInfo
)
os.environ |= {
    "DB_HOST": os.getenv("TEST_DB_HOST", "127.0.0.1"),
    "DB_PORT": os.getenv("TEST_DB_PORT", "3306"),
    "DB_NAME": os.getenv("TEST_DB_NAME", "spotlight_inspections_test"),
    "DB_USER": os.getenv("TEST_DB_USER", "root"),
    "DB_PASSWORD": os.getenv("TEST_DB_PASSWORD", ""),
    "JWT_PUBLIC_KEY": publica.decode(),
    "INTERNAL_API_KEY": "chave-interna-de-teste",
    "AUTH_URL": "http://auth",
    "SPOTS_URL": "http://spots",
    "BOOKINGS_URL": "http://bookings",
    "LOG_LEVEL": "critical",
    "RABBITMQ_URL": "",
}


def token(role: str, sub: int = 9, id_artista: int | None = None, **extra) -> dict:
    claims = {
        "sub": str(sub),
        "role": role,
        "id_artista": id_artista,
        "iss": "spotlight-auth",
        "aud": "spotlight",
        "exp": time.time() + 600,
    } | extra
    return {"Authorization": f"Bearer {jwt.encode(claims, chave, 'RS256')}"}


class Simulados:
    """Respostas dos outros serviços. None dá 404; "erro" dá 500."""

    def __init__(self):
        self.licenca = {
            "valida": True,
            "motivo": None,
            "categoria_id": 1,
            "nome_utilizador": "ana",
        }
        self.reserva = {"id_reserva": 7}
        self.spot = {"localizacao": "RIBEIRA", "ruido_max_db": 70, "categorias_permitidas": []}
        self.suspensao = {}
        self.estatisticas = []
        self.notificacao = {}
        self.pedidos: list[httpx.Request] = []

    def __call__(self, request: httpx.Request) -> httpx.Response:
        self.pedidos.append(request)
        for parte, data in {
            "/licenca": self.licenca,
            "/suspensao": self.suspensao,
            "/regras": self.spot,
            "/estatisticas": self.estatisticas,
            "/notificacoes": self.notificacao,
        }.items():
            if request.url.path.endswith(parte):
                break
        else:  # /reservas/ativa devolve sempre 200, com data null se não houver
            if self.reserva == "erro":
                return httpx.Response(500)
            return httpx.Response(200, json={"data": self.reserva})
        if data == "erro":
            return httpx.Response(500)
        return httpx.Response(404 if data is None else 200, json={"data": data})


@pytest.fixture(scope="session")
def api():
    for _ in range(2):  # a migração tem de poder repetir-se em cada deploy
        subprocess.run([sys.executable, "-m", "app.migrate"], cwd=RAIZ, check=True)
    from fastapi.testclient import TestClient

    from app.main import app

    with TestClient(app) as cliente:
        yield cliente


@pytest.fixture
def outros(api):
    from app.clients import servicos

    simulados = Simulados()
    for cliente in (servicos.auth, servicos.spots, servicos.bookings):
        cliente.http._transport = httpx.MockTransport(simulados)
        cliente._falhas, cliente._aberto_ate = 0, 0.0
    return simulados
