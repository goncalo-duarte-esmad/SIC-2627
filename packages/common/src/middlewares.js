import { ConnectionError } from 'sequelize'
import { serviceUnavailableError, validationError } from './errors.js'

const LIGACAO_PERDIDA = ['PROTOCOL_CONNECTION_LOST', 'ECONNRESET', 'ECONNREFUSED', 'EPIPE']
const bdIndisponivel = (err) =>
  err instanceof ConnectionError || LIGACAO_PERDIDA.includes(err.parent?.code)

export function rejectEmptyPatch(req, _res, next) {
  if (req.method === 'PATCH' && Object.keys(req.body ?? {}).length === 0) {
    throw validationError({ body: ['Envia pelo menos um campo para atualizar.'] })
  }
  next()
}

export function validateIdParam(_req, _res, next, id, nome) {
  if (!/^[1-9]\d{0,9}$/.test(id)) {
    throw validationError({ [nome]: [`O parâmetro (${id}) tem de ser um número válido.`] })
  }
  next()
}

export function notFoundHandler(_req, res) {
  res.status(404).json({ error: 'Not Found', message: 'Endpoint não encontrado' })
}

// Mantém o formato { error, message, details } que a web e o mobile já interpretam.
export function createErrorHandler(logger) {
  return (err, _req, res, next) => {
    if (res.headersSent) return next(err)
    const responder = (status, error, message, details = null) =>
      res.status(status).json({ error, message, details })

    if (err.type === 'entity.parse.failed') {
      return responder(400, 'Payload JSON inválido', 'O corpo do pedido não é JSON válido.')
    }
    if (err.name === 'SequelizeUniqueConstraintError') {
      const campos = err.errors.map((e) => e.path).join(', ')
      return responder(409, 'Conflict error', 'Registo duplicado.', {
        conflict: [`Já existe um registo com o mesmo valor (${campos}).`],
      })
    }
    if (err.name === 'SequelizeValidationError') {
      return responder(
        400,
        'Validation failed',
        'Os dados fornecidos não cumprem os requisitos do sistema.',
        Object.fromEntries(err.errors.map((e) => [e.path, [e.message]])),
      )
    }

    if (bdIndisponivel(err)) {
      logger.error({ err }, 'base de dados indisponível')
      err = serviceUnavailableError('base_de_dados')
    }
    const status = err.status ?? err.statusCode ?? 500
    if (status >= 500 && status !== 503) {
      logger.error({ err }, 'erro não tratado')
      return responder(500, 'Internal Server Error', 'Ocorreu um erro interno.')
    }
    return responder(status, err.message, err.message, err.errors ?? null)
  }
}
