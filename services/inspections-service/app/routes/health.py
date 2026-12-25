from fastapi import APIRouter
from fastapi.responses import JSONResponse
from sqlalchemy import text

from app.core.database import SessionLocal

router = APIRouter(prefix="/health", include_in_schema=False)


@router.get("/live")
async def live():
    return {"status": "ok"}


@router.get("/ready")
async def ready():
    try:
        async with SessionLocal() as session:
            await session.execute(text("SELECT 1"))
    except Exception:
        return JSONResponse({"status": "sem base de dados"}, 503)
    return {"status": "ok"}
