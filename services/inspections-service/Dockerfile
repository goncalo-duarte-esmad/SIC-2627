# syntax=docker/dockerfile:1
# Construir a partir da raiz: docker build -f services/inspections-service/Dockerfile .

# 1. Dependências num ambiente virtual, com o pip e a cache que não vão para a imagem final
FROM python:3.12-slim AS dependencias
RUN python -m venv /venv
COPY services/inspections-service/requirements.txt .
RUN /venv/bin/pip install --no-cache-dir -r requirements.txt

# 2. Imagem final
FROM python:3.12-slim
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 PATH=/venv/bin:$PATH
RUN useradd --system app
COPY --from=dependencias /venv /venv
WORKDIR /app
COPY services/inspections-service/alembic.ini ./
COPY services/inspections-service/migrations migrations
COPY services/inspections-service/app app
USER app
EXPOSE 3004
# Só verifica o processo: se dependesse da base de dados, uma falha dela reiniciava todos os serviços.
HEALTHCHECK --interval=10s --timeout=3s --start-period=15s --start-interval=2s --retries=3 \
  CMD ["python", "-c", "import urllib.request; urllib.request.urlopen('http://127.0.0.1:3004/health/live', timeout=2)"]
CMD ["python", "-m", "app"]
