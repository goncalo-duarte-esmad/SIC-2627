# SpotLight

Plataforma de gestão de espaços públicos ("spots") para artistas de rua, em microserviços.
Projeto final de Serviços e Interfaces para a Cloud, FMAD/UTP, 2026/2027, Grupo 14.

| Perfil | Cliente | O que faz |
|---|---|---|
| Autarquia (`admin`) | Web | Define spots e regras, aprova licenças, consulta relatórios |
| Artista (`artista`) | Mobile | Consulta o mapa e a disponibilidade, reserva e cancela |
| Fiscal (`fiscal`) | Mobile | Confirma licença e reserva no local, regista ocorrências e penalizações |

Uma conta nova começa como `utilizador`: pode seguir artistas e pedir licença.

| Serviço | Responsabilidade | Tecnologia | Depende de |
|---|---|---|---|
| [auth-service](services/auth-service) | Contas, JWT, artistas, licenças, seguidores | Node.js, Express, Sequelize, MySQL | spots |
| [spots-service](services/spots-service) | Spots, categorias, regras locais e globais | Node.js, Express, Sequelize, MySQL, GraphQL | nenhum |
| [bookings-service](services/bookings-service) | Reservas, disponibilidade, notificações | Node.js, Express, Sequelize, MySQL | auth, spots |
| [inspections-service](services/inspections-service) | Fiscalizações, ocorrências, penalizações, relatórios, auditoria | Python, FastAPI, SQLAlchemy, MySQL | bookings, auth, spots |
| [gateway](gateway) | Ponto de entrada único | Nginx | todos |
| RabbitMQ (opcional) | Notificações e auditoria por eventos | RabbitMQ | nenhum |

## Documentação

- [Relatório final](docs/relatorio-final.md): requisitos, decisões, comparação com o monólito e uso de IA
- [Arquitetura](docs/arquitetura.md): divisão em serviços, tecnologias, padrões, eventos e acoplamento
- [Diagramas](docs/diagramas.md): arquitetura e sequências
- [Infraestrutura](docs/infraestrutura.md): Swarm, escala, logs, pontos únicos de falha

## 1. Pré-requisitos

| Ferramenta | Versão | Docker Swarm | Desenvolvimento |
|---|---|---|---|
| Git | qualquer | Sim (no Windows, inclui o Git Bash e o openssl) | Sim |
| Node.js | 22.12 ou superior | Sim | Sim |
| Docker | 25 ou superior | Sim | Para os testes de integração |
| Python | 3.12 | Não | Sim |
| MySQL | 8 | Não | Sim |

Reserva cerca de 2 GB de memória para o Docker. Os comandos partem da raiz do repositório e são para Git Bash, Linux ou macOS.

## 2. Arrancar em Docker Swarm

É a forma recomendada: não é preciso preencher nenhuma configuração.

1. Obtém o código:
   ```bash
   git clone https://github.com/goncalo-duarte-esmad/SPOTLIGHT-SIC-2627.git
   cd SPOTLIGHT-SIC-2627
   ```
2. Ativa o Swarm (só na primeira vez) e gera os segredos, que ficam em `infra/secrets`, fora do Git:
   ```bash
   docker swarm init
   npm run preparar
   ```
3. Constrói as imagens:
   ```bash
   npm run imagens
   ```
4. Publica a stack:
   ```bash
   docker stack deploy -c infra/stack.yml -c infra/stack.mysql.yml --detach=true spotlight
   ```
   Ou, com a mensageria opcional:
   ```bash
   docker stack deploy -c infra/stack.yml -c infra/stack.mysql.yml -c infra/stack.rabbitmq.yml --detach=true spotlight
   ```
5. Espera até os serviços mostrarem `2/2` e as migrações `1/1 completed` (menos de um minuto). Algumas tentativas falhadas das migrações no início são normais: esperam pelo MySQL.
   ```bash
   docker stack services spotlight
   ```

| Endereço | O que é |
|---|---|
| `http://localhost:3000` | API, através do gateway |
| `https://localhost:3443` | O mesmo, com um certificado próprio (o browser avisa) |
| `http://localhost:15672` | Consola do RabbitMQ, se ligado. Credenciais em `infra/secrets/rabbitmq_utilizador.json` |

Escalar, ver logs e parar:

```bash
docker service scale spotlight_spots-service=5
npm run logs -- --nivel 40 --desde 15m
docker stack rm spotlight
docker volume rm spotlight_mysql   # APAGA os dados
```

O resto (três máquinas, versões novas, simulação de falhas) está em [infraestrutura](docs/infraestrutura.md).

### Contas de demonstração

| Conta | Perfil | Password |
|---|---|---|
| `admin@spotlight.local` | Autarquia | `infra/secrets/admin_password` |
| `fiscal@demo.local` | Fiscal | `infra/secrets/demo_password` |
| `artista@demo.local` | Artista com licença aprovada | `infra/secrets/demo_password` |

A primeira migração cria uma reserva **a decorrer nesse momento**, com a duração de uma hora, no spot 1. Durante essa hora, fiscalizar o artista 1 no spot 1 dá `conforme`. Para a repetir, apaga o volume e volta a publicar.

## 3. Verificar

### Swagger

Abre no browser:

- `http://localhost:3000/api/auth/docs`
- `http://localhost:3000/api/spots/docs`
- `http://localhost:3000/api/reservas/docs`
- `http://localhost:3000/api/fiscalizacoes/docs`

Para experimentar rotas protegidas, faz login no Swagger do auth, copia o `token` e usa o botão **Authorize**.

### GraphQL

```bash
TOKEN=$(curl -s http://localhost:3000/api/auth/login -H 'Content-Type: application/json' \
  -d "{\"email\":\"admin@spotlight.local\",\"password\":\"$(cat infra/secrets/admin_password)\"}" \
  | node -p 'JSON.parse(fs.readFileSync(0)).token')

curl -s http://localhost:3000/api/graphql -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"query":"{ spots { id_spot localizacao latitude longitude } }"}'
```

Resposta esperada: `{"data":{"spots":[{"id_spot":1,"localizacao":"RUA SANTA CATARINA",...`

### Postman

1. Importa `docs/postman/spotlight.postman_collection.json`.
2. Importa `infra/secrets/spotlight-local.postman_environment.json`, criado por `npm run preparar` já com as passwords, e escolhe-o no canto superior direito.
3. Em **Run collection**, corre todas as pastas por ordem. Os 98 pedidos têm de passar.

### Teste ponta a ponta

```bash
npm run test:e2e               # sem mensageria
npm run test:e2e:mensageria    # com o RabbitMQ ligado: confirma também a auditoria
```

## 4. Variáveis de ambiente

### Swarm

Nenhuma é obrigatória. Definem-se antes de `npm run imagens` e de `docker stack deploy`.

| Variável | Omissão | Uso |
|---|---|---|
| `TAG` | `1.0` | Versão das imagens |
| `REGISTRY` | vazio | Prefixo do registo de imagens |
| `HTTP_PORT`, `HTTPS_PORT` | `3000`, `3443` | Portas públicas |
| `RABBITMQ_UI_PORT` | `15672` | Porta da consola do RabbitMQ |
| `ADMIN_EMAIL` | `admin@spotlight.local` | Primeiro administrador |
| `LOG_LEVEL` | `info` | Nível mínimo dos logs |
| `SEED_DEMO` | `true` | Dados de demonstração |

### Serviços

Em desenvolvimento ficam no `.env` de cada serviço, a partir do `.env.example`. Qualquer variável marcada com * aceita a forma `NOME_FILE`, com o caminho de um ficheiro: é assim que o Swarm entrega os segredos.

| Variável | Serviços | Uso |
|---|---|---|
| `PORT` | todos | 3001 a 3004 |
| `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER` | todos | Base de dados do serviço |
| `DB_PASSWORD` * | todos | Password do utilizador MySQL |
| `DB_SSL_CA_FILE` | todos | CA do MySQL; ativa o TLS |
| `DB_ALLOW_PUBLIC_KEY_RETRIEVAL` | Node.js | `true` só para MySQL em `localhost` sem TLS |
| `JWT_PUBLIC_KEY` * | todos | Validar tokens |
| `JWT_PRIVATE_KEY` * | auth | Assinar tokens |
| `JWT_EXPIRES_IN` | auth | Validade do token (`1d`) |
| `INTERNAL_API_KEY` * | todos | Chamadas entre serviços |
| `AUTH_URL`, `SPOTS_URL`, `BOOKINGS_URL` | quem deles depende | Endereço dos outros serviços |
| `RABBITMQ_URL` * | auth, bookings, inspections | Vazio: mensageria desligada |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` * | auth, na migração | Primeiro administrador |
| `SEED_DEMO`, `SEED_DEMO_PASSWORD` * | na migração | Dados de demonstração |
| `SHUTDOWN_DELAY_S` | todos | Segundos a atender depois da ordem para sair |
| `LOG_LEVEL` | todos | `debug`, `info`, `warn`, `error` |

## 5. Arrancar em desenvolvimento

1. Instala as dependências e gera os segredos:
   ```bash
   npm install
   npm run preparar
   cd services/inspections-service
   python -m venv .venv
   source .venv/Scripts/activate    # em Linux e macOS: source .venv/bin/activate
   pip install -r requirements-dev.txt
   cd ../..
   ```
2. Troca as passwords em `infra/mysql/criar-bases.sql` e corre o script no MySQL como administrador. Cria uma base e um utilizador por serviço. Não guardes as tuas passwords no Git.
3. Em cada serviço, copia `.env.example` para `.env` e preenche as passwords.
4. Cria as tabelas e os dados iniciais. Pode repetir-se sem duplicar nada:
   ```bash
   npm run migrate:dev -w services/auth-service
   npm run migrate:dev -w services/spots-service
   npm run migrate:dev -w services/bookings-service
   (cd services/inspections-service && python -m app.migrate)
   ```
5. Arranca cada serviço no seu terminal:
   ```bash
   npm run dev:auth
   npm run dev:spots
   npm run dev:bookings
   cd services/inspections-service && python -m app
   ```

O gateway só funciona dentro do Swarm. Em desenvolvimento, cada serviço responde na sua porta: por exemplo, `http://localhost:3001/api/auth/docs`.

Para experimentar a mensageria, arranca um RabbitMQ descartável e acrescenta `RABBITMQ_URL=amqp://teste:teste@localhost:5699` aos `.env` do auth, do bookings e do inspections:

```bash
docker compose -f infra/compose.teste.yml up -d rabbitmq
```

## 6. Testes

| Comando | Quantos | Precisa de |
|---|---|---|
| `npm run test:unit` | 42 | Nada além das dependências instaladas |
| `npm run test:integration` | 65 | Docker: cria e remove um MySQL e um RabbitMQ próprios |
| `npm run test:e2e` | 1 percurso | A stack a correr |
| `npm run test:e2e:mensageria` | 2 percursos | A stack a correr, com o RabbitMQ |

- **Unitários:** regras de negócio nos `services`, com a base de dados e os outros serviços substituídos. Exemplos: cancelar a exatamente 24 horas, repetir após um deadlock, nunca encurtar uma suspensão.
- **Integração:** endpoints contra um MySQL real. O caso principal envia 20 reservas simultâneas e sobrepostas e exige que só uma seja aceite.
- **Ponta a ponta:** do registo à penalização, através do gateway.

Se o Python não estiver em `services/inspections-service/.venv`, indica-o: `PYTHON=/caminho/python npm run test:unit`.

## 7. Aplicações cliente

```bash
cd apps/web
npm install
npm run dev
```

A web envia `/api` para `localhost:3000`. A aplicação móvel está em [spotlight-mobile](https://github.com/LUKOM-rgb/spotlight-mobile).

A web já usa a nova API: o artista pede a licença e reserva, e a Autarquia decide licenças, gere spots e regras e cancela reservas com motivo (em **Perfil** e **Spots**).

**Por fazer:** o mobile ainda usa a API anterior em dois pontos. Reservar é agora `POST /api/reservas` com `id_spot` no corpo (antes, `POST /api/reservas/{id_spot}`), e consultar reservas exige token.

## Estrutura

```
apps/web/          Aplicação web da Autarquia (Vue)
gateway/           Ponto de entrada (Nginx)
services/          Um diretório por microserviço, com testes unitários e de integração
packages/common/   Código técnico partilhado pelos serviços Node.js, sem regras de negócio
infra/             Stack do Docker Swarm, MySQL, RabbitMQ, segredos e scripts
docs/              Relatório, arquitetura, diagramas, infraestrutura e coleção Postman
tests/e2e/         Teste ponta a ponta
```

A versão anterior, em monólito, está em [project-spotlight](https://github.com/LUKOM-rgb/project-spotlight).
