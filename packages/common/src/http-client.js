import CircuitBreaker from 'opossum'
import { getCorrelationId } from './logging.js'
import { serviceUnavailableError } from './errors.js'

const esperar = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/**
 * Cliente REST para outro microserviço: timeout, uma repetição e circuit breaker.
 * Só repete GET ou operações marcadas como idempotentes.
 * Respostas 4xx são respostas válidas do serviço: não repetem nem abrem o circuito.
 */
export function createServiceClient({
  name,
  baseUrl,
  internalKey,
  logger,
  timeoutMs = 2000,
  retries = 1,
  breaker: opcoesBreaker = {},
}) {
  async function tentativa(method, path, body) {
    const headers = { 'X-Internal-Key': internalKey }
    const correlationId = getCorrelationId()
    if (correlationId) headers['X-Correlation-Id'] = correlationId
    if (body !== undefined) headers['Content-Type'] = 'application/json'

    const resposta = await fetch(new URL(path, baseUrl), {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    })
    if (resposta.status >= 500) throw new Error(`${name} respondeu ${resposta.status}`)
    const texto = await resposta.text()
    return { status: resposta.status, body: texto ? JSON.parse(texto) : null }
  }

  const breaker = new CircuitBreaker(tentativa, {
    timeout: false, // o AbortSignal já trata do timeout e cancela o pedido
    errorThresholdPercentage: 50,
    volumeThreshold: 5,
    resetTimeout: 10_000,
    ...opcoesBreaker,
  })
  breaker.on('open', () => logger?.warn({ dependencia: name }, 'circuito aberto'))
  breaker.on('close', () => logger?.info({ dependencia: name }, 'circuito fechado'))

  return {
    async request(method, path, { body, idempotent = method === 'GET' } = {}) {
      const tentativas = idempotent ? retries + 1 : 1
      for (let n = 1; ; n++) {
        try {
          return await breaker.fire(method, path, body)
        } catch (error) {
          logger?.warn({ dependencia: name, tentativa: n, erro: error.message }, 'chamada falhou')
          if (n >= tentativas || breaker.opened) throw serviceUnavailableError(name)
          await esperar(100 + Math.random() * 100)
        }
      }
    },
  }
}
