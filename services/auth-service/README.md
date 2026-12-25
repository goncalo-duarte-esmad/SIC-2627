# auth-service

Contas, JWT, artistas, licenças e seguidores. Node.js, Express, Sequelize, MySQL. Porta 3001.

- **Tabelas:** Utilizador, Artista, Seguidor, EventoPendente
- **API:** `/api/auth`, `/api/utilizadores`, `/api/artistas`, `/api/seguidores`
- **Rotas internas:** estado da licença, suspensão
- **Depende de:** spots-service (validar a categoria)
- **Eventos (opcional):** emite `licenca.decidida`
- **OpenAPI:** `openapi.yaml`

Instruções de execução no [README principal](../../README.md#5-arrancar-em-desenvolvimento).
