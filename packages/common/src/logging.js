import { AsyncLocalStorage } from 'node:async_hooks'
import { randomUUID } from 'node:crypto'
import pino from 'pino'
import pinoHttp from 'pino-http'

const contexto = new AsyncLocalStorage()
export const getCorrelationId = () => contexto.getStore()?.correlationId
export const runWithCorrelation = (correlationId, fn) => contexto.run({ correlationId }, fn)

export function createLogger(service) {
  return pino({
    level: process.env.LOG_LEVEL ?? 'info',
    base: { service, instance: process.env.HOSTNAME },
    timestamp: pino.stdTimeFunctions.isoTime,
    // Junta o correlation ID a qualquer log emitido durante um pedido.
    mixin: () => {
      const correlationId = getCorrelationId()
      return correlationId ? { correlationId } : {}
    },
  })
}

// Aceita o ID do gateway (ou cria um), devolve-o ao cliente e guarda-o para as chamadas seguintes.
export function correlation(req, res, next) {
  const recebido = req.get('x-correlation-id')
  const correlationId = /^[\w-]{8,64}$/.test(recebido ?? '') ? recebido : randomUUID()
  res.set('X-Correlation-Id', correlationId)
  contexto.run({ correlationId }, next)
}

export function requestLogger(logger) {
  return pinoHttp({
    logger,
    autoLogging: { ignore: (req) => req.url.startsWith('/health') },
    // Sem headers nem body: evita tokens e passwords nos logs.
    serializers: {
      req: (req) => ({ method: req.method, url: req.url }),
      res: (res) => ({ statusCode: res.statusCode }),
    },
    customLogLevel: (_req, res, err) =>
      err || res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info',
  })
}
