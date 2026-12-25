# SpotLight: relatório final

**Plataforma de Organização Inteligente de Atuações Artísticas em Ambiente Urbano**

Licenciatura em Tecnologias e Desenvolvimento Web, Serviços e Interfaces para a Cloud
Faculdade de Media Artes e Design, Universidade Técnica do Porto
Docente: Prof. Doutor Eduardo Peixoto
Grupo 14: André Pinheiro, Gonçalo Duarte, Lucas Silva
Vila do Conde, dezembro de 2026

> **Rascunho.** Os pontos marcados com **[CONFIRMAR]** dependem de informação que só o grupo tem. Apaga esta nota antes de entregar.

## Índice

1. [Introdução](#1-introdução)
2. [Contexto e domínio](#2-contexto-e-domínio)
3. [Requisitos](#3-requisitos)
4. [Divisão em microserviços](#4-divisão-em-microserviços)
5. [Arquitetura e comunicação](#5-arquitetura-e-comunicação)
6. [Diagramas de sequência](#6-diagramas-de-sequência)
7. [Análise dos requisitos não funcionais](#7-análise-dos-requisitos-não-funcionais)
8. [Microserviços e monólito](#8-microserviços-e-monólito)
9. [Testes](#9-testes)
10. [Uso de inteligência artificial](#10-uso-de-inteligência-artificial)
11. [Conclusões](#11-conclusões)
12. [Anexo: onde está cada alínea](#anexo-onde-está-cada-alínea)

## 1. Introdução

O SpotLight gere a ocupação de espaços públicos por artistas de rua. A versão anterior era um monólito: uma aplicação web em Vue, um backend em Express e uma base de dados MySQL. Este projeto transforma-a num sistema distribuído de quatro microserviços, com um ponto de entrada único, executado em Docker Swarm.

O relatório explica como o domínio foi dividido, que padrões foram usados e porquê, e o que se ganhou e perdeu com a mudança. Os resultados apresentados foram medidos no sistema a correr. O que não foi testado está identificado como tal.

## 2. Contexto e domínio

Os artistas disputam os melhores locais e a autarquia tem dificuldade em controlar quem atua, onde e com que licença. O sistema serve três perfis:

- **Autarquia:** define os locais autorizados, os horários e as regras, e decide as licenças.
- **Artistas de rua:** consultam os spots disponíveis e reservam períodos de atuação.
- **Fiscais municipais:** confirmam no local se o artista tem licença e reserva válidas, e registam ocorrências e penalizações.

### Regras de negócio

- Só um artista com licença aprovada, dentro da validade e sem suspensão pode reservar.
- As reservas são feitas em blocos de 30 minutos, dentro do horário e dos limites do spot.
- Cada bloco de um spot só pode ter uma reserva.
- O artista pode cancelar até 24 horas antes, inclusive. Depois, só a Autarquia, com motivo.
- Cada spot pode ter regras próprias de ruído, duração e tipo de arte, que se combinam com as globais.

### Operações principais

Registar e autenticar, pedir e decidir licenças, consultar o mapa, reservar, cancelar, fiscalizar e penalizar.

## 3. Requisitos

### Requisitos funcionais

A prioridade vai de 1 a 5, tal como na primeira entrega. A coluna API mostra onde cada requisito é cumprido.

| ID | Requisito | Prior. | Serviço | API |
|---|---|---|---|---|
| RF01 | Registar artistas | 5 | auth | `POST /api/auth/register`, `POST /api/artistas` |
| RF02 | Autenticar artistas, fiscais e administradores | 5 | auth | `POST /api/auth/login` |
| RF03 | Consultar e atualizar perfis | 4 | auth | `GET`, `PATCH /api/utilizadores/me` |
| RF04 | Gerir contas de fiscais e administradores | 4 | auth | `POST /api/utilizadores/contas`, `PATCH`, `DELETE /api/utilizadores/{id}` |
| RF05 | Remover contas | 3 | auth | `DELETE /api/utilizadores/{id}` |
| RF06 | Definir spots no mapa | 5 | spots | `POST /api/spots` |
| RF07 | Atribuir regras a cada spot | 4 | spots | `PUT /api/spots/{id}/regras` |
| RF08 | Editar e remover spots | 4 | spots | `PATCH`, `DELETE /api/spots/{id}` |
| RF09 | Visualizar o mapa | 5 | spots | `POST /api/graphql`, `GET /api/spots` |
| RF10 | Consultar a disponibilidade | 5 | bookings | `GET /api/reservas/disponibilidade` |
| RF11 | Reservar um spot | 5 | bookings | `POST /api/reservas` |
| RF12 | Cancelar reservas | 4 | bookings | `DELETE /api/reservas/{id}` |
| RF13 | Impedir reservas sobrepostas ou inválidas | 5 | bookings | Regras de `POST` e `PATCH /api/reservas` |
| RF14 | Notificar os artistas | 3 | bookings | `GET /api/notificacoes` |
| RF15 | Validar a presença de um artista | 4 | inspections | `POST /api/fiscalizacoes` |
| RF16 | Penalizar os artistas | 4 | inspections | `POST /api/penalizacoes` |
| RF17 | Registar ocorrências | 4 | inspections | `POST /api/ocorrencias` |
| RF18 | Consultar históricos de fiscalização | 3 | inspections | `GET /api/fiscalizacoes`, `/api/relatorios/fiscalizacao` |
| RF19 | Gerir licenças | 4 | auth | `PATCH /api/artistas/{id}/licenca` |
| RF20 | Relatórios de utilização, reservas e ocorrências | 3 | inspections | `GET /api/relatorios/utilizacao`, `/auditoria` |
| RF21 | Configurar regras globais | 4 | spots | `PATCH /api/regras` |

Todos estão implementados ao nível da API. A aplicação web foi adaptada e cobre o percurso do artista e a gestão da Autarquia: licenças, spots, regras e cancelamentos. Ficam só na API a validação de presenças, as penalizações, as notificações, os relatórios e a criação de contas internas. **A aplicação móvel não foi adaptada**: usa ainda o formato antigo do pedido de reserva.

As notificações (RF14) ficam disponíveis para consulta na aplicação. Não há envio de push nem de email.

### Requisitos não funcionais

| ID | Requisito | Categoria | Estado |
|---|---|---|---|
| RNF01 | Só utilizadores com licença válida reservam | Segurança | Cumprido: verificado em cada reserva |
| RNF02 | Operação 24/7 | Disponibilidade | Parcial: ver [capítulo 7](#71-alta-disponibilidade) |
| RNF03 | Ações relevantes registadas | Segurança | Cumprido: logs, autor de cada ação e auditoria por eventos |
| RNF04 | Interfaces para telemóvel, em uso ao ar livre | Usabilidade | Fora do âmbito desta entrega: pertence à aplicação móvel |
| RNF05 | Escalar sem alterar a configuração | Escalabilidade | Cumprido |
| RNF06 | Nenhuma reserva sobreposta, mesmo com pedidos simultâneos | Fiabilidade | Cumprido |
| RNF07 | Seguir um pedido em todos os serviços | Observabilidade | Cumprido |

O RNF05, o RNF06 e o RNF07 foram acrescentados à lista da primeira entrega, para cobrir a escalabilidade, a fiabilidade e a observabilidade pedidas no enunciado.

## 4. Divisão em microserviços

A divisão segue os subdomínios do negócio, e não as tabelas ou os perfis. Cada fronteira responde a três perguntas: quem é dono da regra, com que frequência muda e que carga recebe.

| Serviço | Pergunta a que responde | Dados | Carga |
|---|---|---|---|
| auth-service | Quem é, e está licenciado? | Utilizador, Artista, Seguidor | Picos de login |
| spots-service | Onde se pode atuar, e com que regras? | Spot, Categoria, regras | Muitas leituras |
| bookings-service | Quem ocupa o quê, e quando? | Reserva, ReservaBloco, Notificacao | Escritas concorrentes |
| inspections-service | O que se verificou no terreno? | Fiscalizacao, Ocorrencia, Penalizacao, EventoAuditoria | Escritas pontuais e relatórios |

- **Identidade e licença ficam juntas** porque mudam na mesma transação. Separá-las criaria uma transação distribuída sem benefício.
- **Spots e reservas ficam separados** porque o mapa é muito lido e pouco alterado, enquanto as reservas exigem consistência forte. O custo é uma chamada remota por reserva.
- **A fiscalização fica separada** porque uma ocorrência existe para lá da reserva, e para os relatórios não competirem com as reservas.

### Database per Service

Cada serviço é o único a aceder à sua base de dados, com um utilizador MySQL que não tem permissões nas outras. Perdem-se as foreign keys entre domínios e os `JOIN`. Foram substituídos por validação por API no momento da escrita, por desativação em vez de eliminação de spots e categorias, e por cópias do nome e do local nos registos históricos.

As quatro bases partilham o mesmo servidor ou cluster MySQL. O isolamento de dados e de permissões mantém-se, mas uma falha de todo o cluster afeta os quatro serviços. Foi a troca escolhida face a quatro clusters de três nós.

### Tecnologias

| Escolha | Razão |
|---|---|
| Node.js, Express e Sequelize em três serviços | Reaproveita modelos e regras do projeto anterior; adequado a I/O |
| Python, FastAPI e SQLAlchemy no inspections | Tecnologia diferente exigida; validação e OpenAPI a partir do mesmo código; consultas agregadas |
| MySQL | Dados relacionais, com transações e chaves únicas, essenciais nas reservas |
| GraphQL no spots | O mapa móvel pede só coordenadas; o detalhe pede também as regras |
| Nginx como gateway | Encaminhamento, TLS e limites sem código próprio |
| RabbitMQ, opcional | Confirmação por mensagem e fila de falhados, com volume baixo |

Usar duas linguagens tem um custo: a validação de tokens, os logs, os timeouts e a mensageria foram escritos duas vezes.

### Camadas

Os quatro serviços têm a mesma organização: `routes` (URI, autenticação e perfil), `controllers` (HTTP), `services` (regras e transações) e `models` (dados). As chamadas a outros serviços estão em `clients`. As mensagens entram pelos `consumers`, que têm nas filas o papel que os controllers têm no HTTP.

## 5. Arquitetura e comunicação

```mermaid
flowchart TB
  web["Web Autarquia<br/>Vue"]
  artistas["App Artistas<br/>React Native"]
  fiscais["App Fiscais<br/>React Native"]

  subgraph swarm["Cluster Docker Swarm"]
    gw["API Gateway<br/>Nginx, 2+ réplicas"]
    auth["auth-service<br/>Node.js, Express"]
    spots["spots-service<br/>Node.js, Express, GraphQL"]
    bookings["bookings-service<br/>Node.js, Express"]
    inspections["inspections-service<br/>Python, FastAPI"]

    mq{{"RabbitMQ (opcional)"}}

    subgraph mysql["Cluster MySQL, 3 nós"]
      dbauth[("spotlight_auth")]
      dbspots[("spotlight_spots")]
      dbbookings[("spotlight_bookings")]
      dbinspections[("spotlight_inspections")]
    end
  end

  web -->|HTTPS| gw
  artistas -->|HTTPS| gw
  fiscais -->|HTTPS| gw

  gw -->|REST| auth
  gw -->|REST e GraphQL| spots
  gw -->|REST| bookings
  gw -->|REST| inspections

  auth ==>|categoria| spots
  bookings ==>|licença| auth
  bookings ==>|regras| spots
  inspections ==>|reserva ativa, notificação| bookings
  inspections ==>|licença, suspensão| auth
  inspections ==>|limites| spots

  auth -- eventos --> mq
  bookings -- eventos --> mq
  inspections -- eventos --> mq
  mq -- notificações --> bookings
  mq -- auditoria --> inspections

  auth -.-> dbauth
  spots -.-> dbspots
  bookings -.-> dbbookings
  inspections -.-> dbinspections
```

### Padrões aplicados

| Padrão | Problema que resolve |
|---|---|
| API Gateway | Uma só morada, e rotas internas inacessíveis de fora |
| Database per Service | Autonomia e isolamento dos dados |
| Token de acesso (JWT RS256) | Cada serviço valida o utilizador sem chamar o auth |
| Timeout, retry e circuit breaker | Não ficar preso a um serviço lento ou em falha |
| Saga com recuperação para a frente | Penalização que escreve em dois serviços |
| Publicar/subscrever, com outbox | Notificar e auditar sem atrasar nem perder eventos |
| Consumidor idempotente | Uma entrega repetida não duplica efeitos |
| Correlation ID | Seguir um pedido em vários serviços |
| Health check | Substituir instâncias avariadas |

### Comunicação

| Tipo | Onde | Porquê |
|---|---|---|
| REST síncrono | Pedidos dos clientes e validações entre serviços | O utilizador precisa da resposta |
| GraphQL | Leitura de spots | O cliente escolhe os campos |
| Eventos assíncronos | Notificações de licença e penalização, auditoria | Ninguém espera pelo resultado |

A mensageria é opcional e está num ficheiro à parte da stack. Sem ela, as penalizações notificam por REST e a auditoria não recebe dados. Reservar e cancelar funcionam da mesma forma.

### Dependências

| De / Para | auth | spots | bookings |
|---|---|---|---|
| **auth** | | Categoria válida | |
| **bookings** | Licença | Horário e regras | |
| **inspections** | Licença, suspensão | Limites | Reserva ativa, notificações |

As chamadas REST não formam ciclos: `spots ← auth ← bookings ← inspections`. Os eventos circulam nos dois sentidos, mas quem emite não espera por quem recebe.

O acoplamento mais forte é temporal: reservar exige o auth e o spots ativos. Cancelar, pelo contrário, só usa dados locais, por decisão de desenho.

| Em baixo | Deixa de funcionar | Continua |
|---|---|---|
| auth | Login, novas reservas | Mapa, consultar e cancelar reservas com token válido |
| spots | Mapa, disponibilidade, novas reservas | Login, consultar e cancelar reservas |
| bookings | Reservas, notificações | Login, mapa, ocorrências, penalizações |
| inspections | Fiscalização, relatórios | Todo o percurso do artista |
| RabbitMQ | Notificações de licença e penalização e auditoria ficam em espera | Todos os pedidos |

## 6. Diagramas de sequência

### 6.1 Registo e login

```mermaid
sequenceDiagram
  autonumber
  actor C as Cliente
  participant G as API Gateway
  participant A as auth-service
  participant D as BD auth
  participant S as Outro serviço

  rect rgba(120, 160, 200, 0.15)
    Note over C,D: Registo
    C->>G: POST /api/auth/register
    G->>A: Encaminha o pedido
    A->>A: Valida campos e cifra a password (bcrypt)
    A->>D: INSERT Utilizador (tipo utilizador)
    alt Email, nome ou telemóvel já existe
      D-->>A: Violação de UNIQUE
      A-->>C: 409 Conflict
    else Dados únicos
      D-->>A: OK
      A-->>C: 201 Created
    end
  end

  rect rgba(120, 200, 150, 0.15)
    Note over C,D: Login
    C->>G: POST /api/auth/login
    G->>A: Encaminha o pedido
    A->>D: SELECT por email ou nome
    D-->>A: Conta e hash
    alt Conta inexistente ou password errada
      A-->>C: 401 Unauthorized
    else Credenciais válidas
      A->>A: Assina o JWT com a chave privada (RS256)
      A-->>C: 200 OK com o token
    end
  end

  rect rgba(200, 180, 120, 0.15)
    Note over C,S: Pedido autenticado
    C->>G: Pedido com Authorization Bearer
    G->>S: Encaminha o pedido
    S->>S: Valida o JWT com a chave pública, sem chamar o auth-service
    alt Token inválido ou expirado
      S-->>C: 401 Unauthorized
    else Perfil sem permissão
      S-->>C: 403 Forbidden
    else Autorizado
      S-->>C: 2xx
    end
  end
```

### 6.2 Criar reserva

```mermaid
sequenceDiagram
  autonumber
  actor R as Artista
  participant G as API Gateway
  participant B as bookings-service
  participant A as auth-service
  participant S as spots-service
  participant D as BD bookings

  R->>G: POST /api/reservas (spot, data, início, fim)
  G->>B: Encaminha o pedido
  B->>B: Valida o JWT, os campos e os blocos de 30 min

  par Licença
    B->>A: GET /internal/artistas/{id}/licenca?data=dia da atuação
    A-->>B: valida, motivo, categoria
  and Regras do spot
    B->>S: GET /internal/spots/{id}/regras
    S-->>B: ativo, horário, regras locais e globais
  end

  alt auth ou spots não responde (timeout, repetição ou circuito aberto)
    B-->>R: 503 Service Unavailable
  else Licença inválida
    B-->>R: 403 Forbidden com o motivo
  else Spot inexistente ou inativo
    B-->>R: 404 Not Found
  else Fora do horário, duração ou tipo de arte não permitido
    B-->>R: 400 Bad Request
  else Antecedência insuficiente
    B-->>R: 409 Conflict
  else Tudo válido
    B->>D: BEGIN
    B->>D: INSERT Reserva
    B->>D: INSERT ReservaBloco (1 a 4 linhas)
    alt Bloco já ocupado
      D-->>B: Violação de UNIQUE
      B->>D: ROLLBACK
      B-->>R: 409 Conflict
    else Blocos livres
      B->>D: INSERT Notificacao
      B->>D: COMMIT
      B-->>R: 201 Created
    end
  end
```

### 6.3 Cancelar reserva

```mermaid
sequenceDiagram
  autonumber
  actor U as Artista ou Autarquia
  participant G as API Gateway
  participant B as bookings-service
  participant D as BD bookings

  U->>G: DELETE /api/reservas/{id}
  G->>B: Encaminha o pedido
  B->>B: Valida o JWT
  B->>D: BEGIN e SELECT Reserva FOR UPDATE
  D-->>B: Reserva

  alt Não existe, ou é de outro artista
    B->>D: ROLLBACK
    B-->>U: 404 Not Found
  else Já cancelada
    B->>D: ROLLBACK
    B-->>U: 409 Conflict
  else Artista, a menos de 24 h do início
    B->>D: ROLLBACK
    B-->>U: 409 Conflict (só a Autarquia pode cancelar)
  else Artista a 24 h ou mais, ou Autarquia com motivo
    B->>D: UPDATE Reserva (estado cancelada, autor, motivo)
    B->>D: DELETE ReservaBloco (liberta o horário)
    B->>D: INSERT Notificacao
    B->>D: COMMIT
    B-->>U: 200 OK
  end

  Note over B: Não chama outros serviços, por isso funciona mesmo com auth ou spots em baixo
```

### 6.4 Fiscalização, ocorrência e penalização

```mermaid
sequenceDiagram
  autonumber
  actor F as Fiscal
  participant G as API Gateway
  participant I as inspections-service
  participant B as bookings-service
  participant A as auth-service
  participant S as spots-service
  participant D as BD inspections

  rect rgba(120, 160, 200, 0.15)
    Note over F,D: Verificar a presença
    F->>G: POST /api/fiscalizacoes (spot, artista)
    G->>I: Encaminha o pedido
    I->>I: Valida o JWT e o perfil fiscal
    par Reserva
      I->>B: GET /internal/reservas/ativa
      B-->>I: Reserva em curso, ou nenhuma
    and Licença
      I->>A: GET /internal/artistas/{id}/licenca
      A-->>I: valida, motivo
    and Limites
      I->>S: GET /internal/spots/{id}/regras
      S-->>I: Ruído, horário, tipo de arte
    end
    alt Algum serviço não respondeu
      I->>I: resultado = inconclusivo
    else Licença válida e reserva ativa
      I->>I: resultado = conforme
    else Falta a licença ou a reserva
      I->>I: resultado = irregular
    end
    I->>D: INSERT Fiscalizacao
    I-->>F: 201 Created com o resultado e os detalhes
  end

  opt Há um incidente a registar
    F->>G: POST /api/ocorrencias (fiscalização, descrição)
    G->>I: Encaminha o pedido
    I->>D: INSERT Ocorrencia (pendente, fiscal do token)
    I-->>F: 201 Created
  end

  opt A infração justifica suspensão
    F->>G: POST /api/penalizacoes (ocorrência, suspensa até)
    G->>I: Encaminha o pedido
    I->>D: INSERT Penalizacao (estado pendente)
    I->>A: PUT /internal/artistas/{id}/suspensao
    alt auth-service responde
      A-->>I: 200 OK
      I->>D: UPDATE Penalizacao (estado aplicada)
      I-->>F: 201 Created
    else auth-service em baixo
      I-->>F: 202 Accepted (suspensão por aplicar)
      loop Até ser aplicada
        I->>A: PUT /internal/artistas/{id}/suspensao (idempotente)
      end
      I->>D: UPDATE Penalizacao (estado aplicada)
    end
    I-)B: Notifica o artista (evento, ou REST se não houver RabbitMQ)
  end
```

### 6.5 Eventos assíncronos

```mermaid
sequenceDiagram
  autonumber
  actor M as Autarquia
  participant A as auth-service
  participant DA as BD auth
  participant Q as RabbitMQ
  participant B as bookings-service
  participant I as inspections-service

  M->>A: PATCH /api/artistas/{id}/licenca
  A->>DA: BEGIN
  A->>DA: UPDATE Artista
  A->>DA: INSERT EventoPendente (licenca.decidida)
  A->>DA: COMMIT
  A-->>M: 200 OK, sem esperar pelo broker

  loop A cada segundo
    A->>DA: SELECT EventoPendente FOR UPDATE SKIP LOCKED
    alt Broker disponível
      A->>Q: Publica o evento
      Q-->>A: Confirma que o guardou
      A->>DA: DELETE EventoPendente
    else Broker em baixo
      Note over A,DA: O evento fica guardado e segue depois
    end
  end

  par Fila bookings.notificacoes
    Q-)B: licenca.decidida
    B->>B: INSERT Notificacao (referência única)
    B-->>Q: ack
  and Fila inspections.auditoria
    Q-)I: licenca.decidida
    I->>I: INSERT EventoAuditoria (ID do evento)
    I-->>Q: ack
  end
```

## 7. Análise dos requisitos não funcionais

As medições foram feitas num só PC, com MySQL de um nó e 30 a 40 leituras por segundo. Mostram o comportamento em falha, não a capacidade máxima: não foram feitos testes de carga até à saturação.

### 7.1 Alta disponibilidade

**Decisões.** O gateway e os quatro serviços têm duas réplicas sem estado. O Swarm verifica cada uma a cada 10 segundos e substitui as que falham. O gateway deixa de esperar por uma réplica ao fim de 500 ms e tenta outra. Os timeouts e o circuit breaker impedem que uma falha se propague.

**Porquê réplicas.** Numa cadeia síncrona, as disponibilidades multiplicam-se. A título ilustrativo, se cada um dos três serviços de uma reserva tivesse 99% de disponibilidade, a reserva teria 0,99³ ≈ 97%. Com duas réplicas independentes por serviço, cada um passaria a 99,99% e a reserva a cerca de 99,97%. A independência só existe se as réplicas estiverem em máquinas diferentes.

| Teste | Resultado |
|---|---|
| Matar uma réplica do auth | 2 falhas em 1609 pedidos; reposta sozinha |
| Matar uma réplica do gateway | 0 falhas em 803 pedidos |
| Parar o auth inteiro | O mapa e a consulta de reservas continuam |
| Matar o MySQL | `503` em cerca de 3 s; leituras repostas em 4 a 7 s |
| Parar o RabbitMQ | Reservar em 28 ms; eventos entregues 10 s depois de voltar |

**Pontos únicos de falha que restam.**

| Componente | Situação | Solução |
|---|---|---|
| Máquina | Num só PC, tudo para com ela | Três máquinas, todas managers do Swarm |
| MySQL | Um nó na demonstração | Cluster de três nós, configurado mas **não testado** |
| Morada pública | O IP de uma máquina deixa de responder se ela cair | IP virtual ou balanceador externo, por fazer |
| RabbitMQ | Um nó | Aceite: a falha não afeta os pedidos e os eventos não se perdem |

A arquitetura permite eliminar os pontos únicos de falha, mas **a demonstração num só PC não o consegue**. **[CONFIRMAR: atualizar se testarem com três máquinas.]**

### 7.2 Escalabilidade

**Decisões.** Os serviços não guardam estado: o token traz a identidade e tudo o resto está na base de dados. O gateway descobre as réplicas por DNS, com 5 segundos de cache, por isso escalar é um só comando:

```bash
docker service scale spotlight_spots-service=5
```

**Resultado.** De 2 para 5 réplicas em 6 segundos, e de volta a 2, com 0 pedidos falhados. Para isso, uma réplica que vai sair continua a atender mais 7 segundos, até o gateway deixar de lhe enviar pedidos.

**Porque escala bem.** A divisão permite reforçar só o serviço com carga. A garantia de não haver sobreposição está na base de dados, e não depende do número de réplicas. Os ciclos em segundo plano usam `SKIP LOCKED` para várias réplicas não repetirem trabalho.

**Limites.** O Swarm não escala sozinho: a "escalabilidade dinâmica" automática referida na primeira entrega exigiria uma ferramenta externa que reagisse a métricas, ou o Kubernetes. Escalar serviços também não escala o MySQL, onde todas as escritas passam pelo nó primário.

### 7.3 Fiabilidade

| Risco | Decisão | Evidência |
|---|---|---|
| Dois artistas no mesmo horário | Chave primária `(id_spot, data_evento, bloco_inicio)` | 20 pedidos simultâneos, uma só reserva |
| Licença suspensa em falta por falha do auth | Saga: fica pendente e repete | Aplicada sozinha 32 s depois de o auth voltar |
| Evento perdido entre a base de dados e o broker | Outbox na mesma transação | Broker parado: todos entregues depois |
| Efeito duplicado por repetição | Operações idempotentes e referências únicas | Teste com o mesmo evento entregue duas vezes |
| Acusar um artista por falha técnica | Fiscalização `inconclusiva` se um serviço não responder | Teste de integração |
| Versão com defeito | Troca uma réplica de cada vez e volta atrás | Configurado; o retrocesso não foi provocado em teste |

**Limites.** Não há cópias de segurança automáticas, e a replicação não as substitui. Entre a consulta da licença e a gravação da reserva há uma janela de milissegundos em que a licença pode ser revogada; a fiscalização volta a verificá-la no local.

### 7.4 Observabilidade e logging

**Decisões.** Cada serviço, em Node.js ou Python, e o gateway escrevem uma linha JSON por evento, com os mesmos campos: hora, nível, serviço, réplica e correlation ID. O nível segue o resultado: `info` para sucesso, `warn` para `4xx` e `error` para `5xx`. As ações de negócio têm um campo `evento` e, quando se aplica, o autor.

O gateway cria o correlation ID, que segue nas chamadas REST e dentro dos eventos. Assim, um pedido pode ser seguido mesmo quando parte do trabalho acontece mais tarde:

```bash
npm run logs -- --id <X-Correlation-Id da resposta>
```

| Pergunta | Onde se responde |
|---|---|
| O que aconteceu a este pedido? | Logs, pelo correlation ID |
| O que está a falhar agora? | Logs, por nível `50` |
| Quem cancelou esta reserva, e quando? | Tabela da reserva e `/api/relatorios/auditoria` |
| Esta réplica está viva? Tem base de dados? | `/health/live` e `/health/ready` |

Logs e auditoria são diferentes. Os logs servem para diagnosticar e desaparecem com os contentores. A auditoria é um dado de negócio, guardada em MySQL e consultável pela Autarquia. É o que cumpre o RNF03.

O Swarm só usa o `/health/live`. Se usasse o que depende da base de dados, uma falha do MySQL reiniciaria todos os serviços sem resolver nada.

**Exemplo prático.** Nos primeiros testes, matar uma réplica causava 7 erros `504`. O log do gateway mostrou que cada pedido tinha tentado uma só réplica durante 2 segundos. Reduzir essa espera para 500 ms eliminou os erros `504`.

**Limites.** Não há métricas agregadas, alertas nem histórico longo de logs. O passo seguinte seria Prometheus e Loki, com o custo de mais componentes para manter disponíveis.

### 7.5 Segurança

As passwords são guardadas com bcrypt. Só o auth-service tem a chave que assina os tokens. As rotas entre serviços exigem uma chave própria e são bloqueadas no gateway. Os segredos são entregues pelo Swarm em ficheiros, e a ligação ao MySQL usa TLS. Entre serviços, o tráfego é HTTP dentro da rede privada do Swarm.

## 8. Microserviços e monólito

### Comparação

O SpotLight existiu nas duas formas, por isso a comparação parte de código real.

| Aspeto | Monólito anterior | Microserviços | Quem ganha |
|---|---|---|---|
| Arrancar | Um processo e uma base de dados | 5 imagens, 11 contentores, migrações e segredos | Monólito |
| Reservar | Leituras locais na mesma base | Duas chamadas de rede e uma transação | Monólito |
| Consistência | Foreign keys e uma transação | Validação por API, saga, outbox | Monólito |
| Relatórios | Um `JOIN` | Composição de dados de dois serviços | Monólito |
| Seguir um erro | Um log | Correlation ID em vários | Monólito |
| Falha parcial | Para tudo | Os outros serviços continuam | Microserviços |
| Escalar | Tudo por igual | Só o serviço com carga | Microserviços |
| Publicar | Tudo de uma vez | Um serviço de cada vez | Microserviços |
| Tecnologia | Uma | A adequada a cada serviço | Microserviços, com custo |
| Limites entre domínios | Fáceis de ignorar | Impostos pela rede e pelas permissões | Microserviços |

Os 11 contentores são duas réplicas de cinco componentes e um MySQL. Com alta disponibilidade real e mensageria passam a ser 16, em três máquinas.

Nem todas as melhorias vieram dos microserviços. O monólito também podia ter réplicas atrás de um balanceador, chaves assimétricas nos tokens ou uma chave única contra sobreposições. Foi a reescrita que deu oportunidade de as fazer.

### Complexidade das transações

É onde a diferença mais se sente. No monólito, suspender um artista e registar a penalização seria isto:

```
BEGIN; INSERT Penalizacao; UPDATE Artista; COMMIT;
```

Agora são dois serviços e duas bases de dados. Foi preciso um estado `pendente`, uma operação que se pode repetir sem efeitos, um processo que tenta de novo, um mecanismo para as réplicas não se atropelarem e uma resposta `202` para dizer "aceite, ainda por aplicar".

A melhor forma de lidar com transações distribuídas foi evitá-las:

- **Reservar** lê de dois serviços mas só escreve num. Não precisa de saga.
- **Cancelar** só usa dados locais.
- **Penalizar** é o único caso com escrita em dois serviços, e o único com saga.

Isto só foi possível porque a licença ficou no auth-service e os blocos de horário no bookings-service. A divisão do domínio decide a complexidade das transações.

### Custos operacionais

- Mais peças para configurar: gateway, redes, segredos, certificados e healthchecks.
- Mais falhas possíveis, algumas só visíveis em execução. Exemplos encontrados: réplicas que saíam antes de o gateway saber, e o DNS do gateway a demorar 30 segundos a repetir.
- Código técnico duplicado entre Node.js e Python.
- Testes mais caros: a integração simula os outros serviços, e o percurso completo exige o sistema inteiro a correr.

### Conclusão da comparação

**Para o tamanho atual do SpotLight, um monólito modular seria a escolha mais económica.** A carga de uma autarquia cabe numa aplicação com duas réplicas, e um grupo de três pessoas não precisa de publicar serviços de forma independente.

Os microserviços compensariam com várias equipas, vários municípios ou cargas muito diferentes entre mapa e reservas. Neste projeto foram um requisito e um objetivo de aprendizagem, e a divisão escolhida procura pagar o menor custo possível por eles.

## 9. Testes

| Nível | Quantos | O que verificam | Infraestrutura |
|---|---|---|---|
| Unitários | 42 | Regras dos `services`, mensageria, chamadas entre serviços | Nenhuma |
| Integração | 65 | Endpoints, permissões, conflitos, migrações, eventos | MySQL e RabbitMQ descartáveis |
| Ponta a ponta | 2 percursos | Do registo à penalização, e a auditoria | Sistema completo |
| Postman | 98 pedidos | As 67 operações da API | Sistema completo |

O teste mais importante envia 20 reservas simultâneas e sobrepostas, e exige exatamente uma aceite e 19 recusadas. Um teste em cada serviço confirma que o OpenAPI corresponde às rotas, para a documentação não ficar desatualizada.

**Por testar:** o cluster MySQL, várias máquinas, carga até à saturação e a aplicação móvel com a nova API. A aplicação web foi testada num browser, com um percurso automatizado do registo à revogação da licença, mas esse teste não faz parte do repositório.

## 10. Uso de inteligência artificial

> **[CONFIRMAR]** Esta secção descreve o que ficou registado no trabalho com o assistente. O grupo tem de a corrigir e completar: que outras ferramentas usou, em que partes, e quem reviu o quê.

### Como foi usada

Foi usado o Claude Code, um assistente de programação da Anthropic, com acesso ao repositório e à linha de comandos. O uso foi **extenso**: grande parte do código dos microserviços, da infraestrutura, dos testes e da documentação, incluindo o rascunho deste relatório, foi gerada pelo assistente a partir de pedidos do grupo.

| Fase | Pedido do grupo | Contributo da IA |
|---|---|---|
| Análise | Comparar a primeira entrega com o enunciado | Lista de lacunas e contradições; proposta de estrutura |
| Decisão | Aprovar a proposta antes de haver código | Alternativas e recomendação |
| Implementação | Quatro serviços, reaproveitando o projeto anterior | Código, migrações, OpenAPI |
| Infraestrutura | Gateway, Swarm, logs e Postman | Configuração, simulação de falhas e correções |
| Bónus | Mensageria e testes | Código e testes |
| Documentação | README, diagramas e relatório | Rascunhos |

O domínio, os requisitos, as regras de negócio e a divisão inicial em quatro serviços vêm da primeira entrega. As entidades e muitas validações vêm do projeto anterior, anterior ao uso descrito aqui. **[CONFIRMAR: autoria do projeto anterior e eventuais créditos a outros autores.]**

### Porquê

- **Tempo:** a conversão tinha de ficar pronta em poucas semanas.
- **Amplitude:** o projeto junta duas linguagens, Nginx, Docker Swarm, MySQL e RabbitMQ.
- **Verificação:** simular falhas e repetir testes é trabalho demorado, que o assistente fez muitas vezes.

### Riscos e controlo

O código gerado pode parecer certo e estar errado. Por isso, cada parte foi executada, e não apenas lida. Exemplos de erros do próprio assistente, encontrados assim:

| Erro | Como foi encontrado |
|---|---|
| Ligação ao MySQL que só funcionava com um utilizador sem password | Seguir o README como um utilizador normal |
| Gateway que não arrancava por falta de permissões | Primeira execução no Swarm |
| Erros `504` ao matar uma réplica | Simulação de falha com carga |
| RabbitMQ sem utilizador criado | Primeira execução do broker |
| Registo de penalizações que falhava ao emitir o evento | Testes de integração |

Outros riscos: aceitar decisões sem as compreender, expor dados e perder autoria. Os segredos desta versão são gerados localmente e não vão para o Git. **[CONFIRMAR: descrever como o grupo reviu e estudou o código.]**

A responsabilidade pelo que é entregue é do grupo, que tem de conseguir explicar cada decisão na defesa.

## 11. Conclusões

O SpotLight passou de um monólito para quatro microserviços com dados isolados, um ponto de entrada replicado e escala por um só comando. A regra central do negócio, não haver reservas sobrepostas, passou a ser garantida pela base de dados, com qualquer número de réplicas.

O que se aprendeu:

- **A divisão do domínio é a decisão mais importante.** Foi ela que permitiu que só uma operação precisasse de uma saga.
- **A alta disponibilidade é uma propriedade do conjunto.** Réplicas dos serviços pouco valem se a base de dados ou a máquina forem únicas.
- **As falhas têm de ser provocadas.** Vários problemas só apareceram ao matar contentores com carga.
- **Os microserviços têm um preço.** Para esta dimensão, um monólito modular seria mais simples e suficiente.

### Trabalho futuro

1. Adaptar a aplicação móvel à nova API e criar nela os ecrãs do fiscal.
2. Testar o cluster MySQL e a stack em três máquinas.
3. Cópias de segurança automáticas, com teste de reposição.
4. Métricas, alertas e escala automática.
5. Notificações push para os artistas.

## Anexo: onde está cada alínea

| Alínea | Onde |
|---|---|
| 1. Contexto e requisitos | Capítulos 2 e 3 |
| 2. Divisão e diagrama | Capítulos 4 e 5 |
| 3. Repositório | `github.com/goncalo-duarte-esmad/SPOTLIGHT-SIC-2627`; versão anterior em `github.com/LUKOM-rgb/project-spotlight` |
| 4. Tecnologias | Capítulo 4 |
| 5. Camadas | Capítulo 4; `services/*/src`, `services/inspections-service/app` |
| 6. Bases de dados | Capítulo 4; migrações de cada serviço |
| 7. API REST | Capítulo 3; Swagger de cada serviço |
| 8. OpenAPI | `/api/auth/docs`, `/api/spots/docs`, `/api/reservas/docs`, `/api/fiscalizacoes/docs` |
| 9. Registo e JWT | Capítulo 6.1; auth-service |
| 10. GraphQL | Capítulos 4 e 5; spots-service, `/api/graphql` |
| 11. Ponto de entrada | Capítulo 5; `gateway/` |
| 12. Logging | Capítulo 7.4; `docs/infraestrutura.md` |
| 13. Postman | `docs/postman/` |
| 14. Contentores e Swarm | `infra/`, `services/*/Dockerfile`; README |
| 15. Alta disponibilidade | Capítulo 7.1; `docs/infraestrutura.md` |
| 16. Escala | Capítulo 7.2 |
| 17. Padrões e dependências | Capítulo 5; `docs/arquitetura.md` |
| 18. Diagramas de sequência | Capítulo 6 |
| 19. Requisitos não funcionais | Capítulo 7 |
| 20. Benefícios, desafios e IA | Capítulos 8 e 10 |
| 21. README | `README.md` |
| 22. Relatório | Este documento |
| Bónus: processos assíncronos | Capítulos 5 e 6.5; `infra/stack.rabbitmq.yml` |
| Bónus: testes | Capítulo 9 |
