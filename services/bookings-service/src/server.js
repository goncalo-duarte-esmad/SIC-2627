import { startServer } from '@spotlight/common'
import app from './app.js'
import config from './config/index.js'
import logger from './config/logger.js'
import mensageria from './config/mensageria.js'
import { notificarArtista } from './consumers/notificacao.consumer.js'
import { sequelize } from './models/index.js'

startServer({
  app,
  port: config.port,
  logger,
  sequelize,
  mensageria,
  consumidores: { 'bookings.notificacoes': notificarArtista },
})
