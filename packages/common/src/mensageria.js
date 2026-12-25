// Mensageria opcional (RabbitMQ), ligada apenas quando existe RABBITMQ_URL.
//
// Transactional outbox: o evento é gravado na tabela EventoPendente dentro da transação de negócio,
// e um ciclo em segundo plano envia-o ao broker. Se o broker estiver em baixo, os pedidos continuam
// a funcionar e os eventos seguem depois. Entrega "pelo menos uma vez": quem consome é idempotente.
// Exchanges e filas estão em infra/rabbitmq/topologia.json.
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { setTimeout as esperar } from 'node:timers/promises'
import amqplib from 'amqplib'
import { DataTypes, Transaction } from 'sequelize'
import { env } from './config.js'
import { getCorrelationId, runWithCorrelation } from './logging.js'

export const EXCHANGE = 'spotlight.eventos'
const LOTE = 100

const colunas = {
  seq: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true },
  id_evento: { type: DataTypes.UUID, allowNull: false },
  tipo: { type: DataTypes.STRING(100), allowNull: false },
  dados: { type: DataTypes.JSON, allowNull: false },
  correlation_id: { type: DataTypes.STRING(64) },
  ocorrido_em: { type: DataTypes.DATE(3), allowNull: false },
}

export const migracaoOutbox = {
  up: ({ context }) => context.createTable('EventoPendente', colunas),
  down: ({ context }) => context.dropTable('EventoPendente'),
}

export function createMessaging({ origem, sequelize, logger, intervaloMs = 1000, pausaMs = 5000 }) {
  const url = env('RABBITMQ_URL', '')
  const ativa = url !== ''
  const EventoPendente = sequelize.define('EventoPendente', colunas)
  let ligacao
  let parada = false

  /** Guarda o evento na mesma transação que altera os dados. Sem broker configurado, não faz nada. */
  async function emitir(tipo, dados, transaction) {
    if (!ativa) return
    await EventoPendente.create(
      {
        id_evento: randomUUID(),
        tipo,
        dados,
        correlation_id: getCorrelationId() ?? null,
        ocorrido_em: new Date(),
      },
      { transaction },
    )
  }

  // READ COMMITTED evita gap locks, que bloqueariam novas reservas enquanto se espera pelo broker.
  // SKIP LOCKED permite que várias réplicas enviem ao mesmo tempo sem repetir eventos.
  const publicarPendentes = (canal) =>
    sequelize.transaction(
      { isolationLevel: Transaction.ISOLATION_LEVELS.READ_COMMITTED },
      async (transaction) => {
        const eventos = await EventoPendente.findAll({
          order: ['seq'],
          limit: LOTE,
          lock: true,
          skipLocked: true,
          transaction,
        })
        if (eventos.length === 0) return 0
        for (const { id_evento, tipo, dados, correlation_id, ocorrido_em } of eventos) {
          const evento = { id: id_evento, tipo, origem, ocorrido_em, correlation_id, dados }
          canal.publish(EXCHANGE, tipo, Buffer.from(JSON.stringify(evento)), {
            persistent: true,
            contentType: 'application/json',
            messageId: id_evento,
          })
        }
        // Só se apagam depois de o broker confirmar que os guardou.
        await Promise.race([
          canal.waitForConfirms(),
          esperar(5000, null, { ref: false }).then(() => {
            throw new Error('o broker não confirmou os eventos')
          }),
        ])
        await EventoPendente.destroy({ where: { seq: eventos.map((e) => e.seq) }, transaction })
        return eventos.length
      },
    )

  async function tratar(canal, tratador, mensagem) {
    let evento
    try {
      evento = JSON.parse(mensagem.content.toString())
      if (!evento.id || !evento.tipo || !evento.dados) throw new Error('faltam campos')
    } catch (err) {
      logger.error({ evento: 'evento_rejeitado', err }, 'mensagem inválida')
      return canal.nack(mensagem, false, false) // segue para a fila spotlight.falhados
    }
    await runWithCorrelation(evento.correlation_id, async () => {
      const contexto = { tipo: evento.tipo, id_evento: evento.id }
      try {
        await tratador(evento)
        canal.ack(mensagem)
        logger.info({ evento: 'evento_processado', ...contexto })
      } catch (err) {
        const definitivo = err.status >= 400 && err.status < 500
        logger.error({ evento: 'evento_falhou', definitivo, err, ...contexto })
        if (!definitivo) await esperar(pausaMs) // ex.: base de dados em baixo
        canal.nack(mensagem, false, !definitivo)
      }
    })
  }

  async function sessao(consumidores) {
    ligacao = await amqplib.connect(url, { timeout: 5000 })
    const atual = ligacao
    const fim = once(atual, 'close').catch(() => {})
    atual.on('error', (err) => logger.warn({ erro: err.message }, 'ligação ao broker perdida'))
    let aberta = true
    // Se um canal fechar, recomeça-se tudo: é mais simples do que recuperar por partes.
    const terminar = () => {
      aberta = false
      atual.close().catch(() => {})
    }
    const vigiar = (canal) => canal.on('error', terminar).on('close', terminar)
    try {
      const saida = vigiar(await atual.createConfirmChannel())
      for (const [fila, tratador] of Object.entries(consumidores)) {
        const canal = vigiar(await atual.createChannel())
        await canal.prefetch(10)
        await canal.consume(fila, (mensagem) => {
          if (!mensagem) return terminar() // a fila foi apagada
          // Se o canal fechar a meio, a mensagem volta a ser entregue.
          tratar(canal, tratador, mensagem).catch(terminar)
        })
      }
      logger.info({ filas: Object.keys(consumidores) }, 'mensageria ligada')
      while (aberta && !parada) {
        if ((await publicarPendentes(saida)) < LOTE) await esperar(intervaloMs)
      }
    } finally {
      terminar()
      await fim
    }
  }

  /** Liga em segundo plano e volta a ligar sempre que for preciso. Nunca impede o arranque. */
  async function iniciar(consumidores = {}) {
    if (!ativa) return logger.info('mensageria desligada: RABBITMQ_URL não definido')
    while (!parada) {
      try {
        await sessao(consumidores)
      } catch (err) {
        if (!parada) logger.warn({ erro: err.message }, 'mensageria indisponível, nova tentativa')
      }
      if (!parada) await esperar(2000)
    }
  }

  async function parar() {
    parada = true
    await ligacao?.close().catch(() => {})
  }

  return { ativa, emitir, iniciar, parar, publicarPendentes, tratar }
}
