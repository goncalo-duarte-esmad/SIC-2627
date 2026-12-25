import { env } from '@spotlight/common'
import logger from './config/logger.js'
import { Artista, Utilizador, sequelize } from './models/index.js'
import { criarConta, criarPrimeiroAdmin } from './services/utilizador.service.js'

// Repetir é seguro: só cria o que falta.
export async function seed() {
  const adminEmail = env('ADMIN_EMAIL', '')
  const adminPassword = env('ADMIN_PASSWORD', '')
  if (adminEmail && adminPassword) {
    const admin = await criarPrimeiroAdmin({ email: adminEmail, password: adminPassword })
    if (admin) logger.info('primeiro administrador criado')
  }

  if (env('SEED_DEMO', 'false') !== 'true') return
  const password = env('SEED_DEMO_PASSWORD', '')
  if (!password) throw new Error('SEED_DEMO=true exige SEED_DEMO_PASSWORD.')
  if (await Utilizador.count({ where: { nome_utilizador: 'fiscal.demo' } })) return

  await criarConta({ email: 'fiscal@demo.local', password, nome_utilizador: 'fiscal.demo' }, 'fiscal')
  const { id_utilizador } = await criarConta({
    email: 'artista@demo.local',
    password,
    nome_utilizador: 'artista.demo',
  })
  // Escreve direto nos modelos: no primeiro arranque o spots-service pode ainda não responder.
  await sequelize.transaction(async (transaction) => {
    const { id_artista } = await Artista.create(
      {
        numero_licenca: 'LIC-DEMO-001',
        validade_licenca: `${new Date().getFullYear() + 2}-12-31`,
        categoria_id: 1,
        estado_licenca: 'aprovada',
      },
      { transaction },
    )
    await Utilizador.update(
      { tipo: 'artista', id_artista },
      { where: { id_utilizador }, transaction },
    )
  })
  logger.info('dados de demonstração criados')
}
