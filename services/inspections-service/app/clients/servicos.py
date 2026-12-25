from datetime import date

from app.clients.base import ServiceClient
from app.core import config

auth = ServiceClient("auth-service", config.AUTH_URL)
spots = ServiceClient("spots-service", config.SPOTS_URL)
bookings = ServiceClient("bookings-service", config.BOOKINGS_URL)


async def obter_licenca(id_artista: int) -> dict | None:
    return await auth.obter(f"/internal/artistas/{id_artista}/licenca")


async def suspender_licenca(id_artista: int, ate: date, id_penalizacao: int) -> bool:
    """Devolve False se o artista já não existir. É idempotente, por isso pode ser repetido."""
    resposta = await auth.request(
        "PUT",
        f"/internal/artistas/{id_artista}/suspensao",
        json={"ate": ate.isoformat(), "id_penalizacao": id_penalizacao},
        idempotente=True,
    )
    if resposta.status_code == 404:
        return False
    resposta.raise_for_status()
    return True


async def obter_spot(id_spot: int) -> dict | None:
    return await spots.obter(f"/internal/spots/{id_spot}/regras")


async def reserva_em_curso(id_spot: int, id_artista: int) -> dict | None:
    return await bookings.obter(
        "/internal/reservas/ativa", id_spot=id_spot, id_artista=id_artista
    )


async def estatisticas_reservas(de: date, ate: date) -> list[dict]:
    return await bookings.obter(
        "/internal/reservas/estatisticas", de=de.isoformat(), ate=ate.isoformat()
    )


async def notificar(id_artista: int, tipo: str, mensagem: str, referencia: str) -> None:
    resposta = await bookings.request(
        "POST",
        "/internal/notificacoes",
        json={
            "id_artista": id_artista,
            "tipo": tipo,
            "mensagem": mensagem,
            "referencia": referencia,
        },
        idempotente=True,  # a referência impede duplicados
    )
    resposta.raise_for_status()


async def fechar() -> None:
    for cliente in (auth, spots, bookings):
        await cliente.http.aclose()
