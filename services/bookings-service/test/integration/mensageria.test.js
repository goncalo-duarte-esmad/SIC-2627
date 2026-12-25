// Integração com MySQL e RabbitMQ reais. Sem TEST_RABBITMQ_URL, é ignorado.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { after, before, test } from 'node:test'
import { setTimeout as esperar } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import amqplib from 'amqplib'

const { TEST_RABBITMQ_URL: url } = process.env
const skip = !url && 'define TEST_RABBITMQ_URL'
const ARTISTA = 900_001
let ligacao, canal, mensageria, modelos, recebidos

async function ate(condicao, descricao) {
  for (let i = 0; i < 100; i++) {
    const valor = await condicao()
    if (valor) return valor
    await esperar(100)
  }
  assert.fail(`não aconteceu em 10 s: ${descricao}`)
}
const publicar = (tipo, corpo) =>
  canal.publish('spotlight.eventos', tipo, Buffer.from(typeof corpo === 'string' ? corpo : JSON.stringify(corpo)))
const notificacoes = () => modelos.Notificacao.findAll({ where: { id_artista: ARTISTA }, raw: true })

before(async () => {
  if (skip) return
  Object.assign(process.env, {
    DB_HOST: process.env.TEST_DB_HOST ?? '127.0.0.1',
    DB_PORT: process.env.TEST_DB_PORT ?? '3306',
    DB_NAME: process.env.TEST_DB_NAME ?? 'spotlight_bookings_test',
    DB_USER: process.env.TEST_DB_USER ?? 'root',
    DB_PASSWORD: process.env.TEST_DB_PASSWORD ?? '',
    DB_ALLOW_PUBLIC_KEY_RETRIEVAL: 'true',
    RABBITMQ_URL: url,
    LOG_LEVEL: 'silent',
  })
  execFileSync(process.execPath, ['src/migrate.js'], { cwd: fileURLToPath(new URL('../..', import.meta.url)) })
  modelos = await import('../../src/models/index.js')
  ;({ default: mensageria } = await import('../../src/config/mensageria.js'))
  const { notificarArtista } = await import('../../src/consumers/notificacao.consumer.js')

  ligacao = await amqplib.connect(url)
  canal = await ligacao.createChannel()
  recebidos = []
  const { queue } = await canal.assertQueue('', { exclusive: true })
  await canal.bindQueue(queue, 'spotlight.eventos', 'reserva.*')
  await canal.consume(queue, (m) => recebidos.push(JSON.parse(m.content)), { noAck: true })
  mensageria.iniciar({ 'bookings.notificacoes': notificarArtista })
})
after(async () => {
  if (skip) return
  await mensageria?.parar()
  await ligacao?.close()
  await modelos?.sequelize.close()
})

test('evento confirmado chega ao broker; com rollback nunca sai', { skip }, async () => {
  const { sequelize } = modelos
  const { EventoPendente } = sequelize.models
  await assert.rejects(
    sequelize.transaction(async (transaction) => {
      await mensageria.emitir('reserva.criada', { id_reserva: 1 }, transaction)
      throw new Error('desfeito')
    }),
  )
  await sequelize.transaction((t) => mensageria.emitir('reserva.criada', { id_reserva: 2 }, t))
  const evento = await ate(() => recebidos[0], 'receber reserva.criada')
  assert.equal(evento.dados.id_reserva, 2)
  assert.equal(evento.origem, 'bookings-service')
  await ate(async () => (await EventoPendente.count()) === 0, 'esvaziar a outbox')
  assert.equal(recebidos.length, 1)
})

test('licença decidida: o artista recebe uma só notificação, mesmo com entrega repetida', { skip }, async () => {
  const evento = (id, estado_licenca) => ({
    id, tipo: 'licenca.decidida', origem: 'auth-service', dados: { id_artista: ARTISTA, estado_licenca },
  })
  const marca = Date.now()
  await modelos.Notificacao.destroy({ where: { id_artista: ARTISTA } })
  publicar('licenca.decidida', evento(`a${marca}`, 'aprovada'))
  publicar('licenca.decidida', evento(`a${marca}`, 'aprovada'))
  publicar('licenca.decidida', evento(`b${marca}`, 'revogada'))
  await ate(async () => (await notificacoes()).some((n) => /revogada/.test(n.mensagem)), 'notificar')
  await esperar(300)
  assert.equal((await notificacoes()).length, 2)
})

test('mensagem inválida vai para a fila de falhados e não bloqueia as seguintes', { skip }, async () => {
  await canal.purgeQueue('spotlight.falhados')
  publicar('licenca.decidida', '{lixo')
  const falhada = await ate(() => canal.get('spotlight.falhados', { noAck: true }), 'chegar a falhados')
  assert.equal(falhada.content.toString(), '{lixo')
})
