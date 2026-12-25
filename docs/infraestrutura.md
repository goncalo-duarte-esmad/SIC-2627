# Infraestrutura e observabilidade

Como o SpotLight corre em Docker Swarm, como se consulta o que aconteceu e o que falha quando algo falha. Os comandos partem da raiz do repositório.

## 1. Ponto de entrada

O Nginx é a única morada pública: `http://localhost:3000` e `https://localhost:3443`. Um ponto de entrada único não é uma instância única: correm duas réplicas, e qualquer máquina do Swarm aceita pedidos e entrega-os a uma réplica ativa.

| Caminho | Serviço |
|---|---|
| `/api/auth`, `/api/utilizadores`, `/api/artistas`, `/api/seguidores` | auth |
| `/api/spots`, `/api/categorias`, `/api/regras`, `/api/graphql` | spots |
| `/api/reservas`, `/api/notificacoes` | bookings |
| `/api/fiscalizacoes`, `/api/ocorrencias`, `/api/penalizacoes`, `/api/relatorios` | inspections |
| `/internal/*` e tudo o resto | `404` |

O gateway também:

- cria ou mantém o `X-Correlation-Id`, e devolve-o na resposta
- trata do CORS e do TLS
- limita os pedidos de login e registo (20 por segundo em cada réplica do gateway, com picos de 40)
- descobre as réplicas por DNS (`tasks.<serviço>`), com cache de 5 segundos: mudar a escala não exige alterar nada
- tenta outra réplica se a primeira não aceitar a ligação em 500 ms; nunca repete um `POST` já enviado

O limite é global, e não por cliente, porque a rede de entrada do Swarm esconde o IP de origem.

## 2. Pôr a correr

Precisas do Docker e do Node.js 22.12 ou superior.

```bash
docker swarm init                 # só na primeira vez
npm run preparar                  # segredos e certificados, em infra/secrets (fora do Git)
npm run imagens                   # constrói as cinco imagens
docker stack deploy -c infra/stack.yml -c infra/stack.mysql.yml --detach=true spotlight
docker stack services spotlight   # pronto quando os serviços mostram 2/2 e as migrações 1/1 completed
```

As migrações falham e repetem até o MySQL aceitar ligações: ver algumas tentativas falhadas no início é normal.

As passwords das contas de demonstração estão em `infra/secrets/admin_password` e `infra/secrets/demo_password`.

### Mensageria opcional

Acrescenta o RabbitMQ, em qualquer altura, repetindo o comando com mais um ficheiro:

```bash
docker stack deploy -c infra/stack.yml -c infra/stack.mysql.yml -c infra/stack.rabbitmq.yml --detach=true spotlight
```

Usa daí em diante sempre os mesmos ficheiros: um deploy sem o último desliga a mensageria nos serviços. Para a remover, faz esse deploy e depois `docker service rm spotlight_rabbitmq`. Eventos ainda não enviados ficam guardados até a voltares a ligar.

A consola está em `http://localhost:15672`, com as credenciais de `infra/secrets/rabbitmq_utilizador.json`. As filas estão na tabela abaixo. Em produção, não publiques esta porta.

| Fila | Recebe | Efeito |
|---|---|---|
| `bookings.notificacoes` | `licenca.decidida`, `penalizacao.aplicada` | Notifica o artista |
| `inspections.auditoria` | Todos os eventos | Histórico em `GET /api/relatorios/auditoria` |
| `spotlight.falhados` | Mensagens que não foi possível tratar | Espera por análise manual |

As mensagens que não foi possível tratar ficam na fila `spotlight.falhados`. Na consola, *Get messages* mostra o conteúdo e o motivo.

Para parar tudo:

```bash
docker stack rm spotlight
docker volume rm spotlight_mysql  # APAGA os dados; o arranque seguinte recria a demonstração
docker volume rm spotlight_rabbitmq  # só se usaste a mensageria
```

### Configuração

| Variável | Omissão | Uso |
|---|---|---|
| `TAG` | `1.0` | Versão das imagens |
| `REGISTRY` | vazio | Prefixo do registo, ex.: `ghcr.io/goncalo-duarte-esmad/` |
| `HTTP_PORT`, `HTTPS_PORT` | `3000`, `3443` | Portas públicas |
| `LOG_LEVEL` | `info` | Nível mínimo dos logs |
| `SEED_DEMO` | `true` | Dados de demonstração; `false` em produção |

Em PowerShell, define-se assim antes do comando: `$env:TAG = '1.1'`.

O certificado é assinado por uma CA própria (`infra/secrets/ca.pem`), por isso o browser avisa enquanto ela não for instalada. Para outros nomes ou IP, define `GATEWAY_HOSTS=192.168.1.10,spotlight.local` antes de `npm run preparar`. Em produção, publica só a porta HTTPS.

### Escalar

```bash
docker service scale spotlight_spots-service=5
docker service scale spotlight_spots-service=2
docker service scale spotlight_auth-service=3 spotlight_bookings-service=4
docker service ps spotlight_spots-service      # onde corre cada réplica
```

Os nomes são `spotlight_gateway`, `spotlight_auth-service`, `spotlight_spots-service`, `spotlight_bookings-service` e `spotlight_inspections-service`.

- O Swarm repõe réplicas que falham, mas **não escala sozinho** com a carga.
- Um novo `docker stack deploy` volta ao número de réplicas do ficheiro.
- **Não escales o `spotlight_mysql` nem o `spotlight_rabbitmq`:** dois servidores sobre os mesmos ficheiros corrompem os dados.

### Publicar uma versão nova

```bash
export TAG=1.1
npm run imagens
docker stack deploy -c infra/stack.yml -c infra/stack.mysql.yml --detach=true spotlight
```

Troca uma réplica de cada vez, e a antiga só sai quando a nova está saudável. Se a nova falhar, o Swarm volta à versão anterior. Muda sempre a `TAG`: com a mesma, o Swarm pode continuar a usar a imagem antiga.

### Healthchecks e reinícios

| Endereço | Verifica | Quem usa |
|---|---|---|
| `/health/live` | O processo responde | Swarm: substitui o contentor após 3 falhas |
| `/health/ready` | A base de dados responde | Pessoas, para diagnóstico |

O Swarm não usa o `ready` de propósito: uma falha do MySQL faria reiniciar todos os serviços, sem resolver nada.

Ao receber ordem para sair, um serviço atende mais 7 segundos antes de fechar, o tempo de o gateway deixar de lhe enviar pedidos.

## 3. Logs

Cada linha é um objeto JSON escrito no stdout. O Docker guarda até 30 MB por contentor.

| Campo | Conteúdo |
|---|---|
| `time`, `level` | Hora UTC; `20` debug, `30` info, `40` aviso (inclui `4xx`), `50` erro (`5xx`) |
| `service`, `instance` | Serviço e réplica |
| `correlationId` | Igual em todos os serviços por onde o pedido passou |
| `evento` | Ação de negócio, ex.: `reserva_criada`, `licenca_suspensa` |
| `req`, `res`, `responseTime` | Pedido HTTP |
| `upstream` | Só no gateway: a réplica que respondeu |

Passwords, tokens e parâmetros da query não são registados.

### Consultar

```bash
npm run logs -- --id <X-Correlation-Id da resposta>       # percurso de um pedido
npm run logs -- --nivel 50 --desde 15m                    # erros recentes
npm run logs -- --evento reserva_criada                   # ação de negócio
npm run logs -- --servico bookings-service --nivel 40     # um serviço, de aviso para cima
npm run logs -- --evento licenca_suspensa --json          # JSON completo, para o jq ou outro programa
docker service logs -f --raw spotlight_gateway            # em direto
```

Exemplo real de uma suspensão, que passa por quatro componentes:

```
INFO  inspections-service c95a…  penalizacao_criada
INFO  auth-service        c95a…  licenca_suspensa
INFO  auth-service        c95a…  PUT /internal/artistas/2/suspensao 200
INFO  inspections-service c95a…  penalizacao_aplicada
INFO  bookings-service    c95a…  POST /internal/notificacoes 201
INFO  gateway             c95a…  POST /api/penalizacoes 201
```

**Limite:** os logs desaparecem com os contentores, e o Swarm só guarda os das últimas cinco tarefas de cada réplica. Para histórico longo, o passo seguinte seria um agregador como o Grafana Loki. Não foi incluído: seria mais um componente com estado para replicar.

## 4. Postman

Importa `docs/postman/spotlight.postman_collection.json` e `infra/secrets/spotlight-local.postman_environment.json`. O segundo é criado por `npm run preparar`, já com as passwords. O modelo sem passwords está em `docs/postman/`.

A coleção tem 98 pedidos, que cobrem as 67 operações dos quatro OpenAPI. Corre as pastas por ordem: cada pedido guarda os IDs e tokens de que os seguintes precisam, e a última apaga ou desativa quase tudo o que foi criado.

## 5. Alta disponibilidade

### Análise

| Componente | Se falhar | Mitigação | Estado |
|---|---|---|---|
| Gateway | Nada entra | 2 réplicas; entrada por qualquer máquina | Testado |
| Serviços | Ver [efeito de cada falha](#efeito-de-cada-falha) | 2 réplicas sem estado; timeout, retry e circuit breaker | Testado |
| MySQL, um nó | Todos respondem `503`; os dados ficam no volume | O Swarm reinicia-o. **Continua a ser um SPOF** | Testado |
| MySQL, cluster | Elege outro primário em segundos; aguenta a perda de 1 nó em 3 | `stack.mysql-cluster.yml`, com 2 routers | Testado com os 3 nós num só PC |
| RabbitMQ, um nó | Os pedidos continuam; notificações de licença e penalização e auditoria ficam em espera | Eventos guardados na base de dados de quem os emite; filas prontas a replicar (quorum) | Testado |
| Máquina | Perdem-se as réplicas que lá estavam | 3 máquinas; o Swarm recria-as nas outras | **Por testar** |
| Managers do Swarm | Sem maioria não se escala nem se recuperam réplicas; o que corre continua | 3 managers: aguenta a perda de 1 | **Por testar** |
| Morada pública | Clientes que usem o IP de uma máquina perdem o acesso se ela cair | IP virtual (keepalived), balanceador externo ou DNS com vários IP | **Por fazer** |
| Rede entre máquinas | A parte sem maioria deixa de aceitar escritas, o que evita dados divergentes | Maiorias do Raft e do MySQL; rede redundante | **Por testar** |
| Registo de imagens | Não se criam réplicas em máquinas sem a imagem | Descarregar antes; o que corre não é afetado | Aceite |

**Num só PC não há alta disponibilidade.** As réplicas protegem contra a falha de um processo, não da máquina. Todos os contentores partilham o mesmo disco, energia e Docker. Isto deve ser dito na defesa.

A replicação também não substitui cópias de segurança: um `DELETE` errado é replicado em milissegundos. As cópias automáticas estão por fazer.

### Efeito de cada falha

| Em baixo | Deixa de funcionar | Continua |
|---|---|---|
| auth | Login, novas reservas | Mapa, consultar e cancelar reservas com token válido |
| spots | Mapa, disponibilidade, novas reservas, pedidos de licença, novas ocorrências | Login, consultar e cancelar reservas |
| bookings | Reservas, notificações, relatório de utilização | Login, mapa, ocorrências, penalizações |
| inspections | Fiscalização, relatórios | Todo o percurso do artista |

### O que foi medido

Num só PC, com o MySQL de um nó e 30 a 40 leituras por segundo:

| Teste | Resultado |
|---|---|
| Escalar spots 2 → 5 → 2 | 5 réplicas em 6 s; 0 pedidos falhados |
| Matar uma réplica do auth | 2 falhas em 1609 pedidos; reposta sozinha |
| Matar uma réplica do gateway | 0 falhas em 803 pedidos |
| Parar o auth inteiro | `503` nesse serviço; spots e consulta de reservas continuam; volta 6 s depois de o repor |
| Matar o MySQL | `503` em cerca de 3 s; leituras voltam em 4 a 7 s, sem reiniciar serviços |
| Parar o RabbitMQ | Reservar em 28 ms, cancelar em 11 ms; eventos entregues 10 s depois de voltar |
| Penalizar com o bookings em baixo | `201`; a notificação chega 8 s depois de o serviço voltar |
| Atualizar todas as imagens | 54 s; 6 falhas em 1648 pedidos |

A última medição foi feita antes de os serviços esperarem 7 segundos ao sair, por isso é um limite pessimista. Parte dessas falhas são ligações que o gateway fecha ao ser substituído; os browsers normalmente repetem as leituras.

### O que foi medido com o cluster MySQL

Os três nós correram no mesmo PC, com cerca de 9 leituras e 5 reservas por segundo.

| Ação | Resultado |
|---|---|
| Instalação de raiz | Pronta em cerca de 2 minutos, sem intervenção |
| Matar o nó primário (2 vezes) | Leituras com `503` durante 6 a 7 s; reservas recuperam até 14 s; **nenhuma reserva aceite se perdeu**; o nó volta sozinho ao cluster |
| Matar um nó secundário | 0 falhas |
| Matar um router | 0 falhas |
| Matar os 3 nós ao mesmo tempo | Fica em `503` até correr `docker service update --force spotlight_mysql-init`; volta 3 s depois, com todos os dados |

### Demonstrar uma falha

Num terminal, `npm run carga -- --segundos 60`. Noutro:

```bash
docker ps --filter name=spotlight_auth-service
docker kill <ID de um contentor>
docker service ps spotlight_auth-service       # mostra a falha e a substituta
```

## 6. Três máquinas

> O cluster MySQL foi testado num só PC. O uso de **várias máquinas nunca foi testado**: ensaia-o antes da defesa.

Para correr o cluster num só PC, com cerca de 4 GB livres para o Docker, dá as três etiquetas à mesma máquina e salta para o passo 3, sem `--with-registry-auth`. Resiste à perda de um nó MySQL, mas não à da máquina.

```bash
docker node update --label-add mysql-1=true --label-add mysql-2=true --label-add mysql-3=true $(docker node ls -q)
```

O cluster começa com bases vazias: não usa os dados de `stack.mysql.yml`. Para trocar entre os dois, corre antes `docker stack rm spotlight`.

Cada máquina do cluster MySQL precisa de cerca de 2 GB livres. Entre elas têm de estar abertas as portas 2377/tcp, 7946/tcp e udp, e 4789/udp.

1. Junta as máquinas, todas como managers:
   ```bash
   docker swarm init --advertise-addr <IP da máquina 1>
   docker swarm join-token manager          # corre o comando mostrado nas outras duas
   docker node update --label-add mysql-1=true <máquina 1>
   docker node update --label-add mysql-2=true <máquina 2>
   docker node update --label-add mysql-3=true <máquina 3>
   ```
2. Publica as imagens num registo a que todas cheguem:
   ```bash
   export REGISTRY=ghcr.io/goncalo-duarte-esmad/
   docker login ghcr.io
   npm run imagens
   docker compose -f infra/stack.yml push
   ```
3. Publica a stack com o cluster:
   ```bash
   docker stack deploy --with-registry-auth -c infra/stack.yml -c infra/stack.mysql-cluster.yml --detach=true spotlight
   docker service logs spotlight_mysql-init
   ```

Se uma migração esgotar as tentativas antes de o cluster estar pronto, repete-a com `docker service update --force spotlight_auth-migrate`. Se os três nós MySQL pararem ao mesmo tempo, o cluster não volta sozinho: `docker service update --force spotlight_mysql-init`.

Entre serviços, o tráfego é HTTP dentro da rede privada do Swarm; só a ligação ao MySQL usa TLS. Entre máquinas numa rede que não controlas, ativa a cifra da rede `app` com `driver_opts: { encrypted: '' }`.
