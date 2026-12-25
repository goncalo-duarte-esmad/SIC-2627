import { createServiceClient } from '@spotlight/common'
import config from '../config/index.js'
import logger from '../config/logger.js'

const cliente = createServiceClient({
  name: 'spots-service',
  baseUrl: config.spotsUrl,
  internalKey: config.internalKey,
  logger,
})

// Horário, estado e regras em vigor, ou null se o spot não existir.
export async function obterRegras(idSpot) {
  const { status, body } = await cliente.request('GET', `/internal/spots/${idSpot}/regras`)
  if (status === 404) return null
  if (status !== 200) throw new Error(`Resposta inesperada do spots-service: ${status}`)
  return body.data
}
