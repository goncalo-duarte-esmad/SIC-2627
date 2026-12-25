import { createServiceApp } from '@spotlight/common'
import logger from './config/logger.js'
import { sequelize } from './models/index.js'
import categoriaRoutes from './routes/categoria.routes.js'
import graphqlRoutes from './routes/graphql.routes.js'
import internalRoutes from './routes/internal.routes.js'
import regraRoutes from './routes/regra.routes.js'
import spotRoutes from './routes/spot.routes.js'

export default createServiceApp({
  logger,
  sequelize,
  openapiUrl: new URL('../openapi.yaml', import.meta.url),
  docsPath: '/api/spots/docs',
  routes(app) {
    app.use('/api/spots', spotRoutes)
    app.use('/api/categorias', categoriaRoutes)
    app.use('/api/regras', regraRoutes)
    app.use('/api/graphql', graphqlRoutes)
    app.use('/internal', internalRoutes)
  },
})
