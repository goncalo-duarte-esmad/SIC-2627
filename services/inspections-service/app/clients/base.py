"""Cliente REST para os outros serviços: timeout, repetição e circuit breaker."""

import asyncio
import logging
import random
import time

import httpx

from app.core.config import INTERNAL_API_KEY
from app.core.errors import service_unavailable
from app.core.logging import correlation_id

logger = logging.getLogger(__name__)

TIMEOUT_S = 2.0
FALHAS_PARA_ABRIR = 5
ESPERA_S = 10.0


class ServiceClient:
    """Ao fim de 5 falhas seguidas deixa de chamar o serviço durante 10 segundos.

    As respostas 4xx são respostas válidas: não se repetem nem contam como falha.
    """

    def __init__(self, nome: str, base_url: str):
        self.nome = nome
        self.http = httpx.AsyncClient(base_url=base_url, timeout=TIMEOUT_S)
        self._falhas = 0
        self._aberto_ate = 0.0

    async def request(self, method: str, path: str, *, idempotente: bool | None = None, **kwargs):
        if idempotente is None:
            idempotente = method == "GET"
        tentativas = 2 if idempotente else 1
        headers = {"X-Internal-Key": INTERNAL_API_KEY}
        if id_ := correlation_id.get():
            headers["X-Correlation-Id"] = id_

        for n in range(1, tentativas + 1):
            if time.monotonic() < self._aberto_ate:
                break
            try:
                resposta = await self.http.request(method, path, headers=headers, **kwargs)
                if resposta.status_code < 500:
                    self._falhas = 0
                    return resposta
                erro = f"respondeu {resposta.status_code}"
            except httpx.HTTPError as exc:
                erro = repr(exc)
            self._registar_falha(n, erro)
            if n < tentativas:
                await asyncio.sleep(random.uniform(0.1, 0.2))
        raise service_unavailable(self.nome)

    def _registar_falha(self, tentativa: int, erro: str) -> None:
        self._falhas += 1
        dados = {"dependencia": self.nome, "tentativa": tentativa, "erro": erro}
        logger.warning("chamada falhou", extra={"dados": dados})
        if self._falhas >= FALHAS_PARA_ABRIR:
            self._aberto_ate = time.monotonic() + ESPERA_S
            logger.warning("circuito aberto", extra={"dados": {"dependencia": self.nome}})

    async def obter(self, path: str, **params):
        """GET que devolve o campo "data", ou None se o recurso não existir."""
        resposta = await self.request("GET", path, params=params)
        if resposta.status_code == 404:
            return None
        resposta.raise_for_status()
        return resposta.json()["data"]
