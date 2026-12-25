import os
import threading

import uvicorn

from app.core.config import PORT

ATRASO = float(os.getenv("SHUTDOWN_DELAY_S", "0"))


class Server(uvicorn.Server):
    """Ao receber SIGTERM, atende mais uns segundos, até o gateway saber que a réplica vai sair."""

    def handle_exit(self, sig, frame):
        threading.Timer(ATRASO, super().handle_exit, (sig, frame)).start()


# log_config=None: os logs do uvicorn seguem o mesmo formato JSON.
Server(
    uvicorn.Config("app.main:app", host="0.0.0.0", port=PORT, log_config=None, access_log=False)
).run()
