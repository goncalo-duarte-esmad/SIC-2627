# SpotLight

Plataforma de gestão de espaços públicos ("spots") para artistas de rua, em microserviços.
Projeto final de Serviços e Interfaces para a Cloud, FMAD/UTP, 2026/2027, Grupo 14.

- **Autarquia:** gere spots e regras, aprova licenças e consulta relatórios.
- **Artista:** pede licença, consulta o mapa, reserva e cancela.
- **Fiscal:** confirma licenças e reservas no local, regista ocorrências e penalizações.

## Arquitetura

| Parte | Função | Tecnologia |
|---|---|---|
| `apps/web` | Site | Vue |
| `gateway` | Ponto de entrada único | Nginx |
| `services/auth-service` | Contas, login, artistas, licenças, seguidores | Node.js, Express |
| `services/spots-service` | Spots, categorias, regras | Node.js, Express, GraphQL |
| `services/bookings-service` | Reservas, disponibilidade, notificações | Node.js, Express |
| `services/inspections-service` | Fiscalizações, ocorrências, penalizações, relatórios | Python, FastAPI |
| `packages/common` | Código partilhado pelos serviços Node.js | Node.js |
| `infra` | Docker Swarm, MySQL, RabbitMQ e scripts | |

Cada serviço tem a sua base de dados MySQL. O RabbitMQ é opcional.

```mermaid
flowchart LR
  web["Site"] --> gw["Gateway"]
  gw --> auth & spots & bookings & inspections
  auth --> spots
  bookings --> auth & spots
  inspections --> auth & spots & bookings
```

As setas mostram quem chama quem.

## Pôr a correr

Precisas de:

- **Node.js** 22.12 ou superior
- **Docker** 25 ou superior, ligado e com cerca de 2 GB de memória livres
- **Git Bash**, só no Windows (vem com o [Git](https://git-scm.com)): usa-o para correr os comandos

Abre um terminal na pasta do projeto e corre:

```bash
docker swarm init      # só na primeira vez
npm run preparar       # cria a pasta infra/secrets, que não vem no GitHub
npm run imagens        # constrói as imagens
docker stack deploy -c infra/stack.yml -c infra/stack.mysql.yml --detach=true spotlight
docker stack services spotlight
```

Está pronto quando os serviços mostram `2/2`, em geral em menos de um minuto. É normal as migrações falharem algumas vezes no início, enquanto esperam pelo MySQL.

Depois, liga o site e abre `http://localhost:5173`:

```bash
cd apps/web
npm install
npm run dev
```

### Contas de demonstração

| Conta | Perfil | Password |
|---|---|---|
| `admin@spotlight.local` | Autarquia | `admin2026` |
| `fiscal@demo.local` | Fiscal | `demo2026` |
| `artista@demo.local` | Artista | `demo2026` |

Estas passwords são públicas: servem só para demonstração. Para usar outras, define `ADMIN_PASSWORD` e `DEMO_PASSWORD` antes do primeiro `npm run preparar`.

### Parar

```bash
docker stack rm spotlight
docker volume rm spotlight_mysql    # opcional: APAGA os dados
```

## Experimentar a API

A API está em `http://localhost:3000`. As funções sem ecrã no site (validação de presenças, penalizações, notificações, relatórios e contas de fiscais) usam-se por aqui.

- **Swagger:** `/api/auth/docs`, `/api/spots/docs`, `/api/reservas/docs` e `/api/fiscalizacoes/docs`. Faz login, copia o `token` e usa o botão **Authorize**.
- **GraphQL:** `POST /api/graphql`, com o token. Exemplo: `{ spots { id_spot localizacao latitude longitude } }`
- **Postman:** importa `docs/postman/spotlight.postman_collection.json` e `infra/secrets/spotlight-local.postman_environment.json`. Corre as pastas por ordem.

## Testes

```bash
npm install
npm run test:unit
npm run test:integration    # precisa do Docker
npm run test:e2e            # precisa da aplicação a correr
```

Os testes do `inspections-service` precisam de Python 3.12:

```bash
cd services/inspections-service
python -m venv .venv
source .venv/Scripts/activate    # em Linux e macOS: source .venv/bin/activate
pip install -r requirements-dev.txt
```

## Escalar, ver logs e simular falhas

```bash
docker service scale spotlight_spots-service=5      # mudar o número de réplicas
npm run logs -- --nivel 40 --desde 15m              # avisos e erros recentes
npm run logs -- --id <X-Correlation-Id>             # percurso de um pedido
```

Para simular uma falha, corre `npm run carga -- --segundos 60` num terminal e, noutro:

```bash
docker ps --filter name=spotlight_auth-service
docker kill <ID de um contentor>
docker service ps spotlight_auth-service            # mostra a falha e a substituta
```

**Não escales o `spotlight_mysql`:** dois servidores sobre os mesmos ficheiros corrompem os dados.

## Opções

**RabbitMQ:** junta `-c infra/stack.rabbitmq.yml` ao comando `docker stack deploy`. Passa notificações e auditoria por eventos.

**Cluster MySQL:** três nós, que aguentam a perda de um. Precisa de cerca de 4 GB livres para o Docker e começa com bases vazias.

```bash
docker stack rm spotlight
docker node update --label-add mysql-1=true --label-add mysql-2=true --label-add mysql-3=true $(docker node ls -q)
docker stack deploy -c infra/stack.yml -c infra/stack.mysql-cluster.yml --detach=true spotlight
```

Se os três nós pararem ao mesmo tempo, recupera-se com `docker service update --force spotlight_mysql-init`.

**Três máquinas:** junta-as com `docker swarm join-token manager`, dá uma etiqueta `mysql-N` a cada uma, publica as imagens num registo (variável `REGISTRY`) e usa o cluster MySQL, com `--with-registry-auth` no deploy.

## Limitações

- Num só PC, a máquina é um ponto único de falha. O cluster MySQL foi testado assim; com várias máquinas, ainda não.
- O MySQL simples e o RabbitMQ têm um só nó.
- O Swarm repõe réplicas que falham, mas não escala sozinho.
- Não há cópias de segurança automáticas.
