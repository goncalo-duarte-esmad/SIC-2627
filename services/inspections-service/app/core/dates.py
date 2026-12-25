from datetime import datetime
from zoneinfo import ZoneInfo

PORTUGAL = ZoneInfo("Europe/Lisbon")


def agora() -> datetime:
    """Hora de Portugal sem fuso, tal como é guardada nas colunas DATETIME."""
    return datetime.now(PORTUGAL).replace(tzinfo=None, microsecond=0)
