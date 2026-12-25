# Arquitetura do SpotLight

Este documento descreve a divisão em serviços, as tecnologias e os padrões. A execução em Docker Swarm, os logs e a análise de pontos únicos de falha estão em [infraestrutura](infraestrutura.md).

## 1. Divisão em serviços

### Critério

A divisão segue os subdomínios do negócio, e não as tabelas ou os perfis de utilizador. Cada fronteira foi escolhida por três razões: quem é dono da regra, com que frequência muda e que carga recebe.

| Serviço | Pergunta a que responde | Dados de que é dono | Perfil de carga |
|---|---|---|---|
| auth-service | Quem é, e está licenciado? | Utilizador, Artista (com licença), Seguidor | Picos de login; uma leitura por reserva |
| spots-service | Onde se pode atuar, e com que regras? | Spot, Categoria, RegraSpot, RegraGlobal | Muitas leituras, poucas escritas |
| bookings-service | Quem ocupa o quê, e quando? | Reserva, ReservaBloco, Notificacao | Escritas concorrentes, críticas |
| inspections-service | O que se verificou no terreno? | Fiscalizacao, Ocorrencia, Penalizacao, EventoAuditoria | Escritas pontuais e consultas agregadas |

### Porquê estas fronteiras

- **Identidade e licença juntas.** A licença é um atributo do artista e as duas alteram-se na mesma transação: pedir a licença muda também o perfil da conta. Separá-las criaria uma transação distribuída sem benefício.
- **Spots separados das reservas.** O mapa é lido por toda a gente e muda raramente; as reservas são escritas em concorrência e exigem consistência forte. Separados, o spots-service escala em leitura sem competir com as transações do bookings-service. O custo é uma chamada remota por reserva.
- **Reservas sozinhas.** É o núcleo do negócio e onde está a regra mais difícil: não haver sobreposição. Um único dono dos dados permite garanti-la com uma transação local.
- **Fiscalização separada.** Cruza dados de todos os outros, mas tem ciclo de vida próprio: uma ocorrência continua a existir depois de a reserva terminar. Também isola os relatórios pesados do caminho crítico das reservas.

### Alternativas rejeitadas

- **Menos serviços**, juntando spots e reservas: eliminava uma chamada remota, mas perdia a escala independente e ficava abaixo dos quatro serviços exigidos.
- **Mais serviços**, separando licenças, notificações ou relatórios: acrescentava comunicação e bases de dados sem uma equipa ou carga que o justificasse.

### Database per Service

Cada serviço é o único que lê e escreve na sua base de dados. Os outros pedem-lhe os dados por API.

| Vantagem | No SpotLight |
|---|---|
| Regras num só sítio | Só o auth-service decide se uma licença é válida |
| Evolução independente | Mudar a tabela `Reserva` não obriga a alterar o inspections-service |
| Falhas contidas | Uma consulta pesada de relatórios não bloqueia as tabelas de reservas |
| Permissões mínimas | Cada serviço tem um utilizador MySQL que só acede à sua base |

O modelo anterior tinha uma só base com foreign keys entre todas as tabelas. Ao separá-la, perdem-se garantias que têm de ser substituídas:

| Antes (monólito) | Agora |
|---|---|
| FK `Artista.categoria_id → Categoria` | O auth-service valida a categoria no spots-service ao gravar |
| Recusar apagar uma categoria com artistas | A categoria é desativada, nunca apagada, e as referências continuam legíveis |
| FK `Reserva → Spot` com `ON DELETE CASCADE` | O spot é desativado; as reservas são mantidas como histórico |
| FK `Reserva → Artista` com `ON DELETE CASCADE` | A reserva guarda o ID; a licença é confirmada ao reservar e ao fiscalizar |
| FK `Ocorrencia → Utilizador, Spot` | O fiscal vem do token; o spot é validado por REST |
| `JOIN` entre reservas, spots e artistas | Composição por API, ou cópia do nome no momento do registo |

**Consequência aceite:** remover um artista ou desativar um spot não cancela as reservas futuras. A Autarquia tem de as cancelar no bookings-service.

**Isolamento lógico e físico.** Para alta disponibilidade, a escolha é um cluster MySQL de três nós (configurado, mas [ainda não testado](infraestrutura.md#6-três-máquinas)) com quatro bases e quatro utilizadores isolados, em vez de quatro clusters com doze contentores. O isolamento de dados e de permissões mantém-se. O que se partilha é a infraestrutura: um problema no cluster inteiro afeta os quatro serviços.

## 2. Justificação tecnológica

### Node.js, Express e Sequelize (auth, spots, bookings)

- **Reaproveitamento.** Os modelos, validações e mensagens de erro do SpotLight anterior já usam esta combinação.
- **Adequação.** Estes serviços fazem sobretudo I/O: base de dados e chamadas REST. O modelo assíncrono do Node.js adequa-se a isso.
- **Exceção.** O bcrypt consome CPU. A biblioteca usada corre-o fora da thread principal, por isso um login não bloqueia os restantes pedidos.

### Python, FastAPI e SQLAlchemy (inspections)

- **Validação e documentação da mesma fonte.** Os modelos Pydantic validam os pedidos e geram o OpenAPI.
- **Consultas agregadas.** O SQLAlchemy Core exprime bem os `GROUP BY` dos relatórios.
- **Chamadas em paralelo.** Uma fiscalização consulta três serviços, e o `asyncio` permite fazê-lo ao mesmo tempo.
- **Baixo risco.** É o serviço com menos código a reaproveitar, porque só `Ocorrencia` já existia. É por isso o melhor candidato a uma tecnologia diferente.

### Contraste

| Aspeto | Node.js / Express / Sequelize | Python / FastAPI / SQLAlchemy |
|---|---|---|
| Contrato da API | OpenAPI escrito à mão, comparado com as rotas por um teste | OpenAPI gerado a partir do código |
| Validação | Funções próprias, herdadas do projeto anterior | Pydantic, declarativa |
| ORM | Active Record: o modelo grava-se a si próprio | Data Mapper: uma sessão gere as entidades |
| Transações | `sequelize.transaction(callback)` | `with session.begin()` |
| Concorrência | Event loop único, assíncrono por natureza | `async` opcional; código bloqueante corre em threads |
| Migrações | Umzug | Alembic |

**Custo da diversidade.** O `packages/common` não serve ao Python: a validação do JWT, os logs, os timeouts e o correlation ID têm de ser reescritos com o mesmo comportamento. São também duas cadeias de dependências e duas imagens base para manter.

### MySQL nos quatro serviços

O diagrama indica "100% MySQL", o que é compatível com o enunciado: a alínea 4 pede uma linguagem **e/ou** uma base de dados diferente, e a diferença está na linguagem e no framework.

Os dados são relacionais em todos os domínios, e as reservas precisam de transações e índices `UNIQUE`. Uma segunda tecnologia de base de dados obrigaria a outra solução de alta disponibilidade, sem um problema concreto que a pedisse.

### REST e GraphQL

O REST é a interface de todos os serviços, também entre si. O GraphQL existe só no spots-service e só para leitura: o mapa móvel pede apenas coordenadas e estado, e as regras só quando o utilizador abre um spot.

A disponibilidade horária não entra no GraphQL. Pertence ao bookings-service, e incluí-la obrigaria o spots-service a depender dele, criando um ciclo.

### Correções ao diagrama da primeira entrega

O [diagrama atual](diagramas.md#arquitetura) substitui o anterior, com estas alterações:

- O gateway passa para dentro do Swarm, com réplicas
- As dependências têm direção e incluem as que faltavam: bookings → auth, inspections → auth e inspections → spots
- "Assíncrona" passa a ser um canal opcional de eventos; os pedidos dos utilizadores são todos REST síncrono
- O GraphQL aparece só no spots-service
- A base de dados deixa de ser uma instância única por serviço

## 3. Camadas

| Camada | Faz | Não faz |
|---|---|---|
| `routes` | Associa URI e método, exige autenticação e perfil | Lógica |
| `controllers` | Lê o pedido, chama o serviço, escolhe o código HTTP | Regras, SQL |
| `services` | Regras de negócio, transações, chamadas a outros serviços | Conhecer `req` e `res` |
| `models` | Tabelas e associações | Regras |

No inspections-service as camadas são as mesmas, dentro de `app/`. O FastAPI acrescenta `schemas/`, com os modelos Pydantic que validam os pedidos e geram o OpenAPI.

`clients/` contém as chamadas a outros microserviços e só é usado por `services`. No monólito, os controllers tinham as três responsabilidades misturadas.

## 4. Padrões aplicados

| Padrão | Razão | Estado |
|---|---|---|
| Database per Service | Autonomia e isolamento | Feito |
| API Gateway | Uma só morada para os clientes; `/internal` fica inacessível de fora | Feito |
| Token de acesso (JWT RS256) | Cada serviço valida sem chamar o auth-service | Feito |
| Validação síncrona | A reserva precisa da resposta antes de confirmar | Feito |
| Timeout e retry | Não ficar preso a um serviço lento | Feito |
| Circuit breaker | Não insistir num serviço em falha | Feito |
| Correlation ID | Seguir um pedido em vários serviços | Feito |
| Health checks | O Swarm substitui instâncias avariadas | Feito |
| Saga com recuperação para a frente | Penalização que suspende a licença | Feito |
| Publicar/subscrever | Juntar interessados num evento sem alterar quem o emite | Feito, opcional |
| Transactional outbox | Não perder eventos quando o broker falha | Feito, opcional |
| Consumidor idempotente | Uma entrega repetida não duplica efeitos | Feito, opcional |

### Autenticação

O auth-service assina os tokens com a chave privada; os outros serviços só têm a pública. Se um deles for comprometido, não consegue emitir tokens, o que não acontecia com o segredo partilhado do projeto anterior.

O token contém o perfil e o `id_artista`, mas **não** o estado da licença. Este pode mudar durante a validade do token, por isso é sempre consultado em direto. Pela mesma razão, uma mudança de perfil só tem efeito total quando o token expira (um dia, por omissão).

Entre serviços, as rotas `/internal/*` exigem o cabeçalho `X-Internal-Key`.

### Eventos assíncronos (opcional)

O RabbitMQ acrescenta-se à stack com um ficheiro à parte. Sem ele, `RABBITMQ_URL` fica vazio, nenhum evento é gravado e tudo funciona por REST.

| Evento | Emitido por | Quando |
|---|---|---|
| `reserva.criada`, `reserva.alterada`, `reserva.cancelada` | bookings | A reserva muda |
| `licenca.decidida` | auth | A Autarquia aprova, rejeita ou revoga uma licença |
| `fiscalizacao.registada`, `ocorrencia.registada`, `penalizacao.aplicada` | inspections | Ação no terreno |

| Fila | Recebe | Efeito |
|---|---|---|
| `bookings.notificacoes` | `licenca.decidida`, `penalizacao.aplicada` | Notifica o artista (RF14) |
| `inspections.auditoria` | Todos | Histórico em `GET /api/relatorios/auditoria` (RF20, RNF03) |
| `spotlight.falhados` | Mensagens que não foi possível tratar | Espera por análise manual |

**Porquê RabbitMQ e não Kafka.** São poucos eventos, cada um tratado uma vez por cada interessado. O RabbitMQ dá confirmação por mensagem e fila de falhados com um só processo. A vantagem do Kafka, reler grandes volumes de histórico, não é necessária: a auditoria fica no MySQL.

**Outbox.** Gravar a reserva e publicar o evento são dois sistemas, e uma falha entre os dois deixaria um sem o outro. Por isso o evento é gravado na tabela `EventoPendente`, na mesma transação da reserva, e um ciclo em segundo plano envia-o. Só é apagado depois de o broker confirmar.

**Consumidores idempotentes.** A entrega é "pelo menos uma vez", logo pode haver repetições. A notificação tem uma `referencia` única e a auditoria usa o ID do evento como chave primária.

**Erros.** Um erro temporário, como a base de dados em baixo, devolve a mensagem à fila após 5 segundos, até 100 vezes. Um erro definitivo, como um formato inválido, vai logo para `spotlight.falhados`.

**O que continua síncrono.** A notificação de reserva criada ou cancelada é gravada na transação da própria reserva. Como os dados são do mesmo serviço, passar por uma fila só acrescentaria atraso.

A ordem de chegada dos eventos não é garantida, e nenhum consumidor depende dela.

### Criar uma reserva: validação síncrona, sem saga

Reservar lê de dois serviços, mas **escreve só num**. Não há nada a compensar noutro lado, logo uma saga seria complexidade sem função:

1. Consultar em paralelo a licença (auth) e as regras (spots)
2. Se alguma falhar, responder `503`: na dúvida, não se reserva
3. Gravar `Reserva` e os seus `ReservaBloco` numa transação local

A sobreposição é impedida por `UNIQUE (id_spot, data_evento, bloco_inicio)`. Uma reserva ocupa um a quatro blocos de 30 minutos, com os limites iniciais da Autarquia. Se dois pedidos simultâneos quiserem o mesmo bloco, a base de dados aceita um e recusa o outro, que recebe `409`. A garantia não depende do número de réplicas. No projeto anterior, a verificação e a gravação eram passos separados e ambos os pedidos podiam passar.

**Janela aceite:** a licença pode ser revogada entre a consulta e a gravação. A fiscalização volta a verificá-la no local.

### Penalizar: saga com recuperação para a frente

Uma penalização com suspensão escreve em **dois** serviços: regista-se no inspections-service e suspende a licença no auth-service.

1. Gravar a penalização com `estado = pendente`
2. Chamar `PUT /internal/artistas/{id}/suspensao`
3. Se correr bem, passar a `aplicada`; se não, um processo periódico repete a chamada (a primeira repetição ocorre entre 30 e 45 segundos depois)

Várias réplicas podem correr este processo: `SELECT ... FOR UPDATE SKIP LOCKED` e um prazo de 30 segundos evitam que tratem a mesma penalização ao mesmo tempo.

Não se compensa apagando a penalização, porque a infração aconteceu e o registo tem de ficar. Repetir é seguro: a operação é idempotente e nunca encurta uma suspensão. Se o artista já não existir, a penalização passa a `falhada`, para decisão da Autarquia.

### Timeouts, retries e circuit breaker

| Parâmetro | Valor | Razão |
|---|---|---|
| Timeout | 2 s | Limite por tentativa |
| Repetições | 1, após 100 a 200 ms | Cobre falhas momentâneas sem multiplicar a carga |
| O que se repete | `GET` e operações marcadas como idempotentes | Evita duplicar efeitos |
| Circuito abre | Node.js: 50% de falhas, com 5 ou mais pedidos. Python: 5 falhas seguidas | Deixa de esperar por um serviço em baixo |
| Nova tentativa | Após 10 s | Recuperação automática |

As respostas `4xx` são respostas normais: não se repetem nem contam como falha. O estado do circuito é de cada réplica. No pior caso, uma chamada demora cerca de 4,2 s; como as consultas da reserva são paralelas, esse é também o seu limite de espera.

### Logs e correlation ID

Cada serviço escreve JSON para o stdout. A consulta e os filtros estão em [infraestrutura](infraestrutura.md#3-logs). Todas as linhas de um pedido têm o mesmo `correlationId`, que segue no cabeçalho `X-Correlation-Id` e volta na resposta. As ações de negócio têm um campo `evento`, como `licenca_decidida`, com o autor. Passwords e tokens não são registados.

## 5. Acoplamento

### Dependências

| De ↓ / Para → | auth | spots | bookings | inspections |
|---|---|---|---|---|
| **auth** | | Categoria válida | | |
| **spots** | | | | |
| **bookings** | Licença | Horário e regras | | |
| **inspections** | Licença, suspensão | Limites do spot | Reserva ativa, notificações | |

O grafo não tem ciclos: `spots ← auth ← bookings ← inspections`. Isto permite arrancar os serviços por ordem e impede falhas em círculo.

### Por tipo

| Tipo | Nível | Onde | Como se reduz |
|---|---|---|---|
| De dados | Baixo | Só IDs partilhados | Nenhum serviço acede à base de outro |
| De contrato | Médio | Rotas `/internal` | Poucos campos, documentados em OpenAPI |
| Temporal | **Alto** ao reservar | bookings precisa de auth e spots ativos | Réplicas, timeout, circuit breaker |
| De código | Baixo | `packages/common` | Só código técnico; as regras ficam em cada serviço |
| De infraestrutura | Médio | Cluster MySQL comum | Três nós; utilizadores isolados |

### O que acontece quando um serviço falha

| Em baixo | Deixa de funcionar | Continua |
|---|---|---|
| auth | Login, novas reservas | Mapa, consultar e cancelar reservas com token válido |
| spots | Mapa, disponibilidade, novas reservas, pedidos de licença, novas ocorrências | Login, consultar e cancelar reservas |
| bookings | Reservas, notificações, relatório de utilização | Login, mapa, ocorrências, penalizações |
| inspections | Fiscalização, relatórios | Todo o percurso do artista |

Cancelar não consulta outros serviços, por decisão de desenho: a regra das 24 horas só precisa de dados locais. Na fiscalização, se um serviço não responder, o resultado é `inconclusivo` em vez de acusar o artista de uma infração.

### Efeito na disponibilidade

Numa cadeia síncrona, as disponibilidades multiplicam-se. A título ilustrativo, com 99,5% em cada um dos três serviços envolvidos, reservar ficaria em 0,995³ ≈ 98,5%. É por isso que cada serviço precisa de réplicas.

### O que a mensageria muda

Os eventos não criam dependências de disponibilidade: quem emite não espera por quem recebe. Com o RabbitMQ ligado, notificar uma penalização deixa de precisar do bookings-service ativo naquele momento. Reservar continua dependente do auth e do spots, porque o artista precisa da resposta antes de sair do ecrã.

O preço é o acoplamento ao formato dos eventos e a consistência eventual: a notificação e a auditoria aparecem um pouco depois da ação.
