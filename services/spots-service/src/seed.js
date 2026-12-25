import logger from './config/logger.js'
import { Categoria, RegraSpot, Spot } from './models/index.js'

// Categorias e uma amostra dos spots do projeto anterior.
export async function seed() {
  if (await Categoria.count()) return
  await Categoria.bulkCreate(
    [
      'Música e Som',
      'Artes Performativas e Físicas',
      'Artes Visuais e Criação ao Vivo',
      'Entretenimento e Variedades',
      'Performances de Risco ou Logística Complexa',
    ].map((nome_categoria, i) => ({ categoria_id: i + 1, nome_categoria })),
  )
  const catarina = { localizacao: 'RUA SANTA CATARINA', abertura: '09:00', fecho: '20:00' }
  const ribeira = { localizacao: 'RIBEIRA', abertura: '10:00', fecho: '22:00' }
  await Spot.bulkCreate([
    { id_spot: 1, ...catarina, longitude: -8.60629, latitude: 41.1485 },
    { id_spot: 2, ...catarina, longitude: -8.60604, latitude: 41.149 },
    { id_spot: 3, ...catarina, longitude: -8.60595, latitude: 41.1495 },
    { id_spot: 4, ...ribeira, longitude: -8.61307, latitude: 41.1404 },
    { id_spot: 5, ...ribeira, longitude: -8.61451, latitude: 41.1402 },
  ])
  await RegraSpot.create({
    id_spot: 4,
    ruido_max_db: 70,
    duracao_max_min: 60,
    observacoes: 'Manter livre a passagem para o cais.',
  })
  logger.info('categorias e spots iniciais criados')
}
