import { agoraEmPortugal, paraHora, paraMinutos } from '@spotlight/common'
import logger from './config/logger.js'
import { Notificacao, Reserva, ReservaBloco, sequelize } from './models/index.js'
import { BLOCO, blocosEntre } from './utils/horario.js'

// Dados para a demonstração: uma reserva a decorrer agora (para fiscalizar já) e outra daqui a 7 dias.
// Os IDs 1 correspondem ao artista e ao spot criados pelos seeds dos outros serviços.
export async function seed() {
  if (process.env.SEED_DEMO !== 'true' || (await Reserva.count())) return

  const { data: hoje, hora } = agoraEmPortugal()
  const inicio = Math.min(Math.floor(paraMinutos(hora) / BLOCO) * BLOCO, 22 * 60 + 30)
  const daquiA7Dias = new Date(Date.parse(hoje) + 7 * 86_400_000).toISOString().slice(0, 10)
  const base = {
    id_spot: 1,
    id_artista: 1,
    spot_local: 'RUA SANTA CATARINA',
    nome_artista: 'artista.demo',
    data_emissao: hoje,
  }
  const reservas = [
    {
      ...base,
      data_evento: hoje,
      hora_inicio: paraHora(inicio),
      hora_fim: paraHora(inicio + 2 * BLOCO),
    },
    { ...base, data_evento: daquiA7Dias, hora_inicio: '15:00:00', hora_fim: '16:00:00' },
  ]
  await sequelize.transaction(async (transaction) => {
    for (const dados of reservas) {
      const { id_reserva } = await Reserva.create(dados, { transaction })
      await ReservaBloco.bulkCreate(
        blocosEntre(dados.hora_inicio, dados.hora_fim).map((bloco_inicio) => ({
          id_spot: dados.id_spot,
          data_evento: dados.data_evento,
          bloco_inicio,
          id_reserva,
        })),
        { transaction },
      )
    }
    await Notificacao.create(
      {
        id_artista: 1,
        tipo: 'boas_vindas',
        mensagem: 'A tua licença de demonstração está aprovada.',
        criada_em: new Date(),
      },
      { transaction },
    )
  })
  logger.info('reservas de demonstração criadas')
}
