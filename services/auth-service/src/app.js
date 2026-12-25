import { createServiceApp } from '@spotlight/common'
import logger from './config/logger.js'
import { sequelize } from './models/index.js'
import artistaRoutes from './routes/artista.routes.js'
import authRoutes from './routes/auth.routes.js'
import internalRoutes from './routes/internal.routes.js'
import seguidorRoutes from './routes/seguidor.routes.js'
import utilizadorRoutes from './routes/utilizador.routes.js'

export default createServiceApp({
  logger,
  sequelize,
  openapiUrl: new URL('../openapi.yaml', import.meta.url),
  docsPath: '/api/auth/docs',
  routes(app) {
    app.use('/api/auth', authRoutes)
    app.use('/api/utilizadores', utilizadorRoutes)
    app.use('/api/artistas', artistaRoutes)
    app.use('/api/seguidores', seguidorRoutes)
    app.use('/internal', internalRoutes)
  },
})
