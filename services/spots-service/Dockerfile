# syntax=docker/dockerfile:1
# Construir a partir da raiz: docker build -f services/spots-service/Dockerfile .

# 1. Dependências de produção, com o npm e a cache que não vão para a imagem final
FROM node:22-slim AS dependencias
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/common/package.json packages/common/
COPY services/spots-service/package.json services/spots-service/
RUN npm ci --omit=dev --workspace=services/spots-service --no-audit --no-fund

# 2. Imagem final: só o Node.js, as dependências e o código
FROM node:22-slim
ENV NODE_ENV=production
WORKDIR /app
COPY --from=dependencias /app ./
COPY packages/common packages/common
COPY services/spots-service services/spots-service
WORKDIR /app/services/spots-service
USER node
EXPOSE 3002
# Só verifica o processo: se dependesse da base de dados, uma falha dela reiniciava todos os serviços.
HEALTHCHECK --interval=10s --timeout=3s --start-period=15s --start-interval=2s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3002/health/live').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
CMD ["node", "src/server.js"]
