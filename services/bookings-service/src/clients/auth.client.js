import { createServiceClient } from '@spotlight/common'
import config from '../config/index.js'
import logger from '../config/logger.js'

const cliente = createServiceClient({
  name: 'auth-service',
  baseUrl: config.authUrl,
  internalKey: config.internalKey,
  logger,
})

// Estado da licença no dia da atuação, ou null se o artista já não existir.
export async function obterLicenca(idArtista, data) {
  const { status, body } = await cliente.request(
    'GET',
    `/internal/artistas/${idArtista}/licenca?data=${data}`,
  )
  if (status === 404) return null
  if (status !== 200) throw new Error(`Resposta inesperada do auth-service: ${status}`)
  return body.data
}
