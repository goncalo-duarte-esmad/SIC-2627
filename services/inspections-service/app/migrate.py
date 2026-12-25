"""Migrações e seed. Corre uma vez por deploy, antes das réplicas: python -m app.migrate"""

import asyncio
import logging
import os
from pathlib import Path

from alembic import command
from alembic.config import Config
from sqlalchemy import func, select

from app.core.config import LOG_LEVEL
from app.core.database import SessionLocal, engine
from app.core.dates import agora
from app.core.logging import configure_logging
from app.models import Ocorrencia
from app.models.enums import EstadoOcorrencia

configure_logging(LOG_LEVEL)
logger = logging.getLogger("migracoes")


async def seed() -> None:
    async with SessionLocal() as session:
        if not await session.scalar(select(func.count()).select_from(Ocorrencia)):
            momento = agora()
            session.add(
                Ocorrencia(
                    data_ocorrencia=momento.date(),
                    hora_ocorrencia=momento.time(),
                    data_envio=momento.date(),
                    local_ocorrencia="RUA SANTA CATARINA",
                    descricao_ocorrencia="Ocorrência de demonstração.",
                    estado_ocorrencia=EstadoOcorrencia.pendente,
                    id_utilizador=1,
                    id_spot=1,
                )
            )
            await session.commit()
            logger.info("ocorrência de demonstração criada")
    await engine.dispose()


if __name__ == "__main__":
    command.upgrade(Config(Path(__file__).parent.parent / "alembic.ini"), "head")
    logger.info("migrações concluídas")
    if os.getenv("SEED_DEMO") == "true":
        asyncio.run(seed())
