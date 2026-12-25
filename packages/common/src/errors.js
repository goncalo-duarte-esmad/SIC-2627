// Reaproveitado do monólito anterior (backend/src/utils/error.utils.js); o formato da resposta mantém-se.
function createError({ status, description, errors }) {
  const error = new Error(description)
  error.status = status
  error.errors = errors
  return error
}

export const validationError = (errors) =>
  createError({ status: 400, description: 'Validation failed', errors })

export const unauthorizedError = (message = 'Autenticação necessária.') =>
  createError({ status: 401, description: message, errors: { authentication: [message] } })

export const forbiddenError = (message = 'Acesso proibido.') =>
  createError({ status: 403, description: message, errors: { authorization: [message] } })

export const notFoundError = (resource, id) =>
  createError({
    status: 404,
    description: 'Resource not found',
    errors: {
      [resource.toLowerCase()]: [`O recurso ${resource} com o ID ${id} não foi encontrado.`],
    },
  })

export const conflictError = (message = 'Conflict') =>
  createError({ status: 409, description: 'Conflict error', errors: { conflict: [message] } })

export const serviceUnavailableError = (servico) =>
  createError({
    status: 503,
    description: 'Service unavailable',
    errors: { [servico]: ['Serviço temporariamente indisponível. Tenta novamente.'] },
  })
