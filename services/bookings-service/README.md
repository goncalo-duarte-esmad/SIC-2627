# bookings-service

Reservas, disponibilidade e notificações. Node.js, Express, Sequelize, MySQL. Porta 3003.

- **Tabelas:** Reserva, ReservaBloco, Notificacao, EventoPendente
- **API:** `/api/reservas`, `/api/notificacoes`
- **Rotas internas:** reserva a decorrer, estatísticas, notificações
- **Depende de:** auth-service (licença), spots-service (regras)
- **Eventos (opcional):** emite `reserva.*`; recebe `licenca.decidida` e `penalizacao.aplicada`
- **OpenAPI:** `openapi.yaml`

Instruções de execução no [README principal](../../README.md#5-arrancar-em-desenvolvimento).
