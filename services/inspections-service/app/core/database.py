import os
import ssl
from collections.abc import AsyncIterator

from sqlalchemy import URL
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.orm import DeclarativeBase

from app.core.config import env


class Base(DeclarativeBase):
    pass


def database_url(driver: str) -> URL:
    return URL.create(
        f"mysql+{driver}",
        username=env("DB_USER"),
        password=env("DB_PASSWORD"),
        host=env("DB_HOST"),
        port=int(env("DB_PORT", "3306")),
        database=env("DB_NAME"),
        query={"charset": "utf8mb4"},
    )


def connect_args() -> dict:
    # Fora de localhost usa-se TLS com a CA do servidor (DB_SSL_CA_FILE).
    if ca := os.getenv("DB_SSL_CA_FILE"):
        contexto = ssl.create_default_context(cafile=ca)
        contexto.check_hostname = False  # o certificado do MySQL não traz o nome do host
        return {"connect_timeout": 3, "ssl": contexto}
    return {"connect_timeout": 3}


engine = create_async_engine(
    database_url("aiomysql"), connect_args=connect_args(), pool_pre_ping=True
)
SessionLocal = async_sessionmaker(engine, expire_on_commit=False)


async def get_session() -> AsyncIterator[AsyncSession]:
    async with SessionLocal() as session:
        yield session
