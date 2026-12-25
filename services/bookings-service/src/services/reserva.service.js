import { Op, col, fn, literal } from 'sequelize'
import {
  agoraEmPortugal,
  conflictError,
  dataValida,
  forbiddenError,
  hojeEmPortugal,
  instanteEmPortugal,
  notFoundError,
  paraMinutos,
  validationError,
} from '@spotlight/common'
import { obterLicenca } from '../clients/auth.client.js'
import { obterRegras } from '../clients/spots.client.js'
import logger from '../config/logger.js'
import mensageria from '../config/mensageria.js'
import { ESTADOS, Reserva, ReservaBloco, sequelize } from '../models/index.js'
import { BLOCO, blocosEntre, validarHorario } from '../utils/horario.js'
import * as notificacaoService from './notificacao.service.js'

const HORA_MS = 3_600_000
// Regra fixa do enunciado. Fica aqui para o cancelamento não depender do spots-service.
const HORAS_CANCELAMENTO = 24

const MOTIVOS = {
  licenca_pendente: 'A tua licença ainda aguarda aprovação da Autarquia.',
  licenca_rejeitada: 'A tua licença foi rejeitada.',
  licenca_revogada: 'A tua licença foi revogada.',
  licenca_suspensa: 'A tua licença está suspensa.',
  licenca_expirada: 'A tua licença não é válida na data da atuação.',
}

const horasAteInicio = ({ data_evento, hora_inicio }) =>
  (instanteEmPortugal(data_evento, hora_inicio) - Date.now()) / HORA_MS

// O MySQL pode escolher uma das transações concorrentes como vítima de deadlock: repete-se.
async function emTransacao(operacao) {
  for (let n = 1; ; n++) {
    try {
      return await sequelize.transaction(operacao)
    } catch (error) {
      if (error.name === 'SequelizeUniqueConstraintError') {
        throw conflictError('O horário escolhido já está reservado.')
      }
      if (error.original?.code !== 'ER_LOCK_DEADLOCK' || n === 5) throw error
      await new Promise((resolve) => setTimeout(resolve, Math.random() * 50 * n))
    }
  }
}

const ocuparBlocos = ({ id_reserva, id_spot }, { data_evento, hora_inicio, hora_fim }, transaction) =>
  ReservaBloco.bulkCreate(
    blocosEntre(hora_inicio, hora_fim).map((bloco_inicio) => ({
      id_spot,
      data_evento,
      bloco_inicio,
      id_reserva,
    })),
    { transaction },
  )

const emitir = (acao, reserva, extra, transaction) => {
  const { id_reserva, id_spot, id_artista, data_evento, hora_inicio, hora_fim } = reserva
  return mensageria.emitir(
    `reserva.${acao}`,
    { id_reserva, id_spot, id_artista, data_evento, hora_inicio, hora_fim, ...extra },
    transaction,
  )
}

// Consulta o auth e o spots em paralelo. Se um falhar, o erro 503 impede a reserva.
async function validarPedido(id_artista, id_spot, horario) {
  const [licenca, regras] = await Promise.all([
    obterLicenca(id_artista, horario.data_evento),
    obterRegras(id_spot),
  ])
  if (!licenca) throw forbiddenError('O teu perfil de artista já não existe.')
  if (!licenca.valida) throw forbiddenError(MOTIVOS[licenca.motivo] ?? 'Licença inválida.')
  if (!regras?.ativo) throw notFoundError('Spot', id_spot)

  const inicio = paraMinutos(horario.hora_inicio)
  const fim = paraMinutos(horario.hora_fim)
  const errors = {}
  if (inicio < paraMinutos(regras.abertura) || fim > paraMinutos(regras.fecho)) {
    errors.horario = [
      `O spot funciona das ${regras.abertura.slice(0, 5)} às ${regras.fecho.slice(0, 5)}.`,
    ]
  }
  if (fim - inicio < regras.duracao_min_min || fim - inicio > regras.duracao_max_min) {
    errors.duracao = [
      `A reserva deve ter entre ${regras.duracao_min_min} e ${regras.duracao_max_min} minutos.`,
    ]
  }
  const permitidas = regras.categorias_permitidas
  if (permitidas.length > 0 && !permitidas.includes(licenca.categoria_id)) {
    errors.categoria = ['O teu tipo de arte não é permitido neste spot.']
  }
  if (Object.keys(errors).length > 0) throw validationError(errors)

  const faltam = horasAteInicio(horario)
  if (faltam <= 0) throw conflictError('O início da reserva já passou.')
  if (faltam < regras.antecedencia_reserva_horas) {
    throw conflictError(
      `Não é possível reservar com menos de ${regras.antecedencia_reserva_horas} horas de antecedência.`,
    )
  }
  return { licenca, regras }
}

export async function criar(utilizador, dados) {
  const { id_spot, data_evento, hora_inicio, hora_fim } = dados
  if (!Number.isInteger(id_spot) || id_spot < 1) {
    throw validationError({ id_spot: ['O campo id_spot é obrigatório e numérico.'] })
  }
  const horario = { data_evento, hora_inicio, hora_fim }
  validarHorario(horario)
  const { id_artista } = utilizador
  const { licenca, regras } = await validarPedido(id_artista, id_spot, horario)

  const reserva = await emTransacao(async (transaction) => {
    const nova = await Reserva.create(
      {
        id_spot,
        id_artista,
        ...horario,
        spot_local: regras.localizacao,
        nome_artista: licenca.nome_utilizador,
        data_emissao: hojeEmPortugal(),
      },
      { transaction },
    )
    await ocuparBlocos(nova, horario, transaction)
    await notificacaoService.registar(
      {
        id_artista,
        tipo: 'reserva_criada',
        mensagem: `Reserva confirmada: ${regras.localizacao}, ${data_evento} às ${hora_inicio.slice(0, 5)}.`,
      },
      transaction,
    )
    await emitir('criada', nova, { por: utilizador.sub }, transaction)
    return nova
  })
  logger.info({ evento: 'reserva_criada', id_reserva: reserva.id_reserva, id_spot, id_artista })
  return Reserva.findByPk(reserva.id_reserva)
}

const garantirAtiva = (reserva) => {
  if (reserva.estado !== 'ativa') throw conflictError('Esta reserva já foi cancelada.')
}

const garantirPrazo = (reserva, acao) => {
  // A exatamente 24 horas do início ainda é permitido.
  if (horasAteInicio(reserva) < HORAS_CANCELAMENTO) {
    throw conflictError(
      `Não é possível ${acao} a reserva com menos de ${HORAS_CANCELAMENTO} horas de antecedência.`,
    )
  }
}

export async function reagendar(id, utilizador, dados) {
  const { id_artista } = utilizador
  const atual = await Reserva.findOne({ where: { id_reserva: id, id_artista } })
  if (!atual) throw notFoundError('Reserva', id)
  garantirAtiva(atual)
  garantirPrazo(atual, 'alterar')

  const horario = {
    data_evento: dados.data_evento ?? atual.data_evento,
    hora_inicio: dados.hora_inicio ?? atual.hora_inicio,
    hora_fim: dados.hora_fim ?? atual.hora_fim,
  }
  validarHorario(horario)
  await validarPedido(id_artista, atual.id_spot, horario)

  await emTransacao(async (transaction) => {
    const reserva = await Reserva.findByPk(id, { transaction, lock: true })
    garantirAtiva(reserva) // pode ter sido cancelada durante as chamadas remotas
    await ReservaBloco.destroy({ where: { id_reserva: reserva.id_reserva }, transaction })
    await ocuparBlocos(reserva, horario, transaction)
    await reserva.update(horario, { transaction })
    await emitir('alterada', reserva, { por: utilizador.sub }, transaction)
  })
  logger.info({ evento: 'reserva_alterada', id_reserva: atual.id_reserva, id_artista })
  return Reserva.findByPk(id)
}

// Só usa dados locais: funciona mesmo com o auth ou o spots em baixo.
export async function cancelar(id, utilizador, motivo) {
  const admin = utilizador.role === 'admin'
  if (admin && !motivo) {
    throw validationError({ motivo: ['A Autarquia tem de indicar o motivo do cancelamento.'] })
  }
  if (motivo !== undefined && (typeof motivo !== 'string' || motivo.length > 255)) {
    throw validationError({ motivo: ['Texto até 255 caracteres.'] })
  }

  const reserva = await emTransacao(async (transaction) => {
    const encontrada = await Reserva.findByPk(id, { transaction, lock: true })
    // 404 também para reservas de outro artista: não revela que existem.
    if (!encontrada || (!admin && encontrada.id_artista !== utilizador.id_artista)) {
      throw notFoundError('Reserva', id)
    }
    garantirAtiva(encontrada)
    if (!admin) garantirPrazo(encontrada, 'cancelar')

    await encontrada.update(
      {
        estado: 'cancelada',
        cancelada_em: new Date(),
        cancelada_por: utilizador.sub,
        motivo_cancelamento: motivo ?? null,
      },
      { transaction },
    )
    await ReservaBloco.destroy({ where: { id_reserva: encontrada.id_reserva }, transaction })
    const { id_artista, spot_local, data_evento, hora_inicio } = encontrada
    await notificacaoService.registar(
      {
        id_artista,
        tipo: 'reserva_cancelada',
        mensagem:
          `Reserva cancelada: ${spot_local}, ${data_evento} às ${hora_inicio.slice(0, 5)}.` +
          (admin ? ` Motivo: ${motivo}` : ''),
      },
      transaction,
    )
    await emitir('cancelada', encontrada, { por: utilizador.sub, motivo: motivo ?? null }, transaction)
    return encontrada
  })
  logger.info({ evento: 'reserva_cancelada', id_reserva: reserva.id_reserva, por: utilizador.sub })
  return reserva
}

const SEM_AUDITORIA = { exclude: ['cancelada_por', 'motivo_cancelamento'] }

const verTudo = (utilizador, id_artista) =>
  ['admin', 'fiscal'].includes(utilizador.role) ||
  (utilizador.id_artista !== null && utilizador.id_artista === Number(id_artista))

export async function listar(utilizador, { id_spot, id_artista, data, estado = 'ativa' }) {
  const errors = {}
  for (const [campo, valor] of Object.entries({ id_spot, id_artista })) {
    if (valor !== undefined && !/^\d+$/.test(valor)) errors[campo] = ['Tem de ser numérico.']
  }
  if (data !== undefined && !dataValida(data)) errors.data = ['Formato: AAAA-MM-DD.']
  if (![...ESTADOS, 'todas'].includes(estado)) {
    errors.estado = [`Valores: ${ESTADOS.join(', ')}, todas.`]
  }
  if (Object.keys(errors).length > 0) throw validationError(errors)
  const completo = verTudo(utilizador, id_artista)
  if (estado !== 'ativa' && !completo) {
    throw forbiddenError('Só podes consultar o histórico das tuas próprias reservas.')
  }

  return Reserva.findAll({
    where: {
      ...(id_spot && { id_spot }),
      ...(id_artista && { id_artista }),
      ...(data && { data_evento: data }),
      ...(estado !== 'todas' && { estado }),
    },
    attributes: completo ? undefined : SEM_AUDITORIA,
    order: ['data_evento', 'hora_inicio'],
  })
}

export async function obter(id, utilizador) {
  const reserva = await Reserva.findByPk(id)
  const visivel =
    reserva && (reserva.estado === 'ativa' || verTudo(utilizador, reserva.id_artista))
  if (!visivel) throw notFoundError('Reserva', id)
  return reserva
}

export async function disponibilidade({ id_spot, data }) {
  if (!/^[1-9]\d*$/.test(id_spot ?? '') || !dataValida(data)) {
    throw validationError({ query: ['Indica id_spot e data (AAAA-MM-DD).'] })
  }
  const regras = await obterRegras(id_spot)
  if (!regras?.ativo) throw notFoundError('Spot', id_spot)

  const ocupados = await ReservaBloco.findAll({ where: { id_spot, data_evento: data } })
  const horas = new Set(ocupados.map((b) => b.bloco_inicio))
  const { antecedencia_reserva_horas, duracao_min_min, duracao_max_min } = regras
  const blocos = blocosEntre(regras.abertura, regras.fecho).map((hora_inicio) => {
    const faltam = horasAteInicio({ data_evento: data, hora_inicio })
    return {
      hora_inicio,
      ocupado: horas.has(hora_inicio),
      // Reservável agora: livre, no futuro e com a antecedência exigida.
      disponivel: !horas.has(hora_inicio) && faltam > 0 && faltam >= antecedencia_reserva_horas,
    }
  })
  return { id_spot: Number(id_spot), data, bloco_min: BLOCO, duracao_min_min, duracao_max_min, blocos }
}

// ---- Contrato interno (inspections-service) ----

export function reservaEmCurso({ id_spot, id_artista }) {
  if (![id_spot, id_artista].every((v) => /^[1-9]\d*$/.test(v ?? ''))) {
    throw validationError({ query: ['Indica id_spot e id_artista.'] })
  }
  const { data, hora } = agoraEmPortugal()
  return Reserva.findOne({
    where: {
      id_spot,
      id_artista,
      estado: 'ativa',
      data_evento: data,
      hora_inicio: { [Op.lte]: hora },
      hora_fim: { [Op.gt]: hora },
    },
    attributes: SEM_AUDITORIA,
  })
}

export async function estatisticas({ de, ate }) {
  if (!dataValida(de) || !dataValida(ate) || de > ate) {
    throw validationError({ periodo: ['Indica "de" e "ate" (AAAA-MM-DD), por ordem.'] })
  }
  const soma = (sql) => fn('SUM', literal(sql))
  const linhas = await Reserva.findAll({
    where: { data_evento: { [Op.between]: [de, ate] } },
    attributes: [
      'id_spot',
      [fn('MAX', col('spot_local')), 'spot_local'],
      [soma("estado = 'ativa'"), 'ativas'],
      [soma("estado = 'cancelada'"), 'canceladas'],
      [
        soma("IF(estado = 'ativa', TIME_TO_SEC(hora_fim) - TIME_TO_SEC(hora_inicio), 0) / 60"),
        'minutos_reservados',
      ],
    ],
    group: ['id_spot'],
    order: ['id_spot'],
    raw: true,
  })
  return linhas.map((l) => ({
    id_spot: l.id_spot,
    spot_local: l.spot_local,
    ativas: Number(l.ativas),
    canceladas: Number(l.canceladas),
    minutos_reservados: Number(l.minutos_reservados),
  }))
}
