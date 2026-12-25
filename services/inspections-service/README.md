# inspections-service

Fiscalizações, ocorrências, penalizações e relatórios. Python, FastAPI, SQLAlchemy, MySQL. Porta 3004.

- **Tabelas:** Fiscalizacao, Ocorrencia, Penalizacao, EventoPendente, EventoAuditoria
- **API:** `/api/fiscalizacoes`, `/api/ocorrencias`, `/api/penalizacoes`, `/api/relatorios`
- **Rotas internas:** não tem
- **Depende de:** bookings-service, auth-service, spots-service
- **Eventos (opcional):** emite `fiscalizacao.registada`, `ocorrencia.registada` e `penalizacao.aplicada`; recebe todos, para a auditoria
- **OpenAPI:** gerado pelo FastAPI

Instruções de execução no [README principal](../../README.md#5-arrancar-em-desenvolvimento).
