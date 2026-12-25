# gateway

Nginx: ponto de entrada único do SpotLight. Rotas, limites e alta disponibilidade em [infraestrutura](../docs/infraestrutura.md#1-ponto-de-entrada).

Só funciona dentro do Docker Swarm, porque encontra as réplicas pelo DNS `tasks.<serviço>`.
