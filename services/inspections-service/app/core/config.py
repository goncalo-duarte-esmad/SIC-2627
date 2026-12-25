import os
from pathlib import Path

from dotenv import load_dotenv

load_dotenv()  # só tem efeito em desenvolvimento, quando existe um .env


def env(nome: str, predefinido: str | None = None) -> str:
    """Lê NOME ou o ficheiro indicado em NOME_FILE (formato dos Docker secrets)."""
    if ficheiro := os.getenv(f"{nome}_FILE"):
        return Path(ficheiro).read_text(encoding="utf-8").strip()
    valor = os.getenv(nome, predefinido)
    if valor is None:
        raise RuntimeError(f"Configuração em falta: define {nome} ou {nome}_FILE.")
    return valor


PORT = int(env("PORT", "3004"))
JWT_PUBLIC_KEY = env("JWT_PUBLIC_KEY")
INTERNAL_API_KEY = env("INTERNAL_API_KEY")
AUTH_URL = env("AUTH_URL")
SPOTS_URL = env("SPOTS_URL")
BOOKINGS_URL = env("BOOKINGS_URL")
LOG_LEVEL = env("LOG_LEVEL", "info").upper()
RABBITMQ_URL = env("RABBITMQ_URL", "")  # vazio: mensageria desligada
