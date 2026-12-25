import { timingSafeEqual, createHash } from 'node:crypto'
import jwt from 'jsonwebtoken'
import { forbiddenError, unauthorizedError } from './errors.js'

export const JWT_OPTIONS = { issuer: 'spotlight-auth', audience: 'spotlight' }

// Cada serviço valida o token localmente, só com a chave pública.
export function createVerifyToken(publicKey) {
  return (req, _res, next) => {
    const header = req.get('authorization')
    if (!header?.startsWith('Bearer ')) {
      throw unauthorizedError('Acesso negado. Token não fornecido.')
    }
    try {
      const claims = jwt.verify(header.slice(7), publicKey, {
        ...JWT_OPTIONS,
        algorithms: ['RS256'],
      })
      req.utilizador = { ...claims, sub: Number(claims.sub) }
    } catch (error) {
      throw unauthorizedError(
        error.name === 'TokenExpiredError'
          ? 'O token expirou. Faz login novamente.'
          : 'Token inválido.',
      )
    }
    next()
  }
}

export const requireRole =
  (...roles) =>
  (req, _res, next) => {
    if (!roles.includes(req.utilizador?.role)) {
      throw forbiddenError(`Acesso proibido. Perfis autorizados: ${roles.join(', ')}.`)
    }
    next()
  }

const digest = (valor) => createHash('sha256').update(valor).digest()

// Protege /internal/*, que o gateway também não expõe.
export function createRequireInternalKey(chave) {
  const esperado = digest(chave)
  return (req, _res, next) => {
    if (!timingSafeEqual(digest(req.get('x-internal-key') ?? ''), esperado)) {
      throw unauthorizedError('Chave interna inválida.')
    }
    next()
  }
}
