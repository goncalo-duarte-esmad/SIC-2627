// Arranque comum aos serviços Node.js: base de dados, app Express, servidor e migrações.
import { readFileSync } from 'node:fs'
import express from 'express'
import { Sequelize } from 'sequelize'
import swaggerUi from 'swagger-ui-express'
import { SequelizeStorage, Umzug } from 'umzug'
import YAML from 'yaml'
import { env } from './config.js'
import { correlation, requestLogger } from './logging.js'
import { createErrorHandler, notFoundHandler, rejectEmptyPatch } from './middlewares.js'

export function createDatabase(logger) {
  const sslCa = env('DB_SSL_CA', '')
  return new Sequelize(env('DB_NAME'), env('DB_USER'), env('DB_PASSWORD'), {
    host: env('DB_HOST'),
    port: Number(env('DB_PORT', '3306')),
    dialect: 'mysql',
    // Fora de localhost usa-se TLS com a CA do servidor (DB_SSL_CA_FILE).
    dialectOptions: {
      connectTimeout: 3000,
      ...(sslCa
        ? { ssl: { ca: sslCa } }
        : { allowPublicKeyRetrieval: env('DB_ALLOW_PUBLIC_KEY_RETRIEVAL', 'false') === 'true' }),
    },
    logging: (sql) => logger.debug({ sql }),
    define: { freezeTableName: true, timestamps: false },
  })
}

export const loadOpenapi = (url) => YAML.parse(readFileSync(url, 'utf8'), { merge: true })

export function createServiceApp({ logger, sequelize, openapiUrl, docsPath, routes }) {
  const app = express()
  app.disable('x-powered-by')
  app.use(correlation, requestLogger(logger), express.json({ limit: '100kb' }), rejectEmptyPatch)

  app.get('/health/live', (_req, res) => res.json({ status: 'ok' }))
  app.get('/health/ready', async (_req, res) => {
    try {
      await sequelize.authenticate()
      res.json({ status: 'ok' })
    } catch {
      res.status(503).json({ status: 'sem base de dados' })
    }
  })

  app.use(docsPath, swaggerUi.serve, swaggerUi.setup(loadOpenapi(openapiUrl)))
  routes(app)
  app.use(notFoundHandler)
  app.use(createErrorHandler(logger))
  return app
}

export function startServer({ app, port, logger, sequelize, mensageria, consumidores }) {
  const server = app.listen(port, (err) => {
    if (err) throw err
    logger.info({ port }, 'serviço a correr')
  })
  mensageria?.iniciar(consumidores)
  // O Swarm envia SIGTERM ao reduzir a escala. O gateway demora uns segundos a saber que a réplica
  // vai sair: até lá continua a atender, e só depois termina os pedidos em curso e sai.
  const atraso = Number(env('SHUTDOWN_DELAY_S', '0')) * 1000
  for (const sinal of ['SIGTERM', 'SIGINT']) {
    process.once(sinal, () => {
      logger.info({ sinal }, 'a encerrar')
      setTimeout(() => {
        server.close(async () => {
          await mensageria?.parar()
          await sequelize.close()
          process.exit(0)
        })
      }, atraso)
    })
  }
}

// Corre uma vez por deploy, antes das réplicas (o sync() no arranque criaria corridas entre elas).
export async function runMigrations({ sequelize, logger, migrations, seed }) {
  const umzug = new Umzug({
    migrations,
    context: sequelize.getQueryInterface(),
    storage: new SequelizeStorage({ sequelize }),
    logger: undefined,
  })
  try {
    const aplicadas = await umzug.up()
    logger.info({ aplicadas: aplicadas.map((m) => m.name) }, 'migrações concluídas')
    await seed?.()
  } catch (err) {
    logger.error({ err }, 'migração falhou')
    process.exitCode = 1
  } finally {
    await sequelize.close()
  }
}
