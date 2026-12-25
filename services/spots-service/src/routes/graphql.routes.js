import { Router } from 'express'
import { createHandler } from 'graphql-http/lib/use/express'
import logger from '../config/logger.js'
import { verifyToken } from '../config/security.js'
import { criarContexto, criarFormatError, rootValue, schema } from '../graphql/schema.js'

const handler = createHandler({
  schema,
  rootValue,
  context: criarContexto,
  formatError: criarFormatError(logger),
})

export default Router().post('/', verifyToken, handler)
