import { createServiceClient } from '@spotlight/common'
import config from '../config/index.js'
import logger from '../config/logger.js'

const cliente = createServiceClient({
  name: 'spots-service',
  baseUrl: config.spotsUrl,
  internalKey: config.internalKey,
  logger,
})

export async function categoriaAtiva(id) {
  const { status, body } = await cliente.request('GET', `/internal/categorias/${id}`)
  if (status === 404) return false
  if (status !== 200) throw new Error(`Resposta inesperada do spots-service: ${status}`)
  return body.data.ativa === true
}
