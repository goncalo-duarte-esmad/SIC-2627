# spots-service

Spots, categorias e regras. Node.js, Express, Sequelize, MySQL, GraphQL. Porta 3002.

- **Tabelas:** Spot, Categoria, RegraSpot, SpotCategoria, RegraGlobal
- **API:** `/api/spots`, `/api/categorias`, `/api/regras`, `/api/graphql`
- **Rotas internas:** categoria, regras do spot
- **Depende de:** nenhum
- **OpenAPI:** `openapi.yaml`

## GraphQL

Só leitura. O mapa pede apenas o necessário e não consulta regras:

```graphql
{ spots { id_spot latitude longitude ativo } }
```

O detalhe junta as regras em vigor:

```graphql
{ spot(id_spot: 4) { localizacao abertura fecho regras { ruido_max_db duracao_max_min observacoes } } }
```

Instruções de execução no [README principal](../../README.md#5-arrancar-em-desenvolvimento).
