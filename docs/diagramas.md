# Diagramas

Representam a arquitetura em três máquinas. O que já foi testado, e com que limites, está em [infraestrutura](infraestrutura.md#5-alta-disponibilidade).

## Arquitetura

Setas contínuas: tráfego de clientes. Setas grossas: dependências REST internas. Tracejado: acesso à base de dados. O RabbitMQ é opcional.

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

Nas sequências seguintes, o gateway acrescenta o `X-Correlation-Id`, que é propagado a todas as chamadas.

## Registo e login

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

## Criar reserva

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

## Cancelar reserva

O limite é inclusivo: a exatamente 24 horas do início ainda é possível cancelar.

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

## Fiscalização, ocorrência e penalização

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

## Eventos assíncronos

Só com o RabbitMQ ligado. O exemplo é a decisão sobre uma licença; as reservas e as penalizações seguem o mesmo percurso.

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
