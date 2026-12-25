import { createServiceApp } from '@spotlight/common'
import logger from './config/logger.js'
import { sequelize } from './models/index.js'
import internalRoutes from './routes/internal.routes.js'
import notificacaoRoutes from './routes/notificacao.routes.js'
import reservaRoutes from './routes/reserva.routes.js'

export default createServiceApp({
  logger,
  sequelize,
  openapiUrl: new URL('../openapi.yaml', import.meta.url),
  docsPath: '/api/reservas/docs',
  routes(app) {
    app.use('/api/reservas', reservaRoutes)
    app.use('/api/notificacoes', notificacaoRoutes)
    app.use('/internal', internalRoutes)
  },
})
