import { validationError } from '@spotlight/common'

const numero = (v) => typeof v === 'number' && Number.isFinite(v)
const intervalo = (min, max) => (v) =>
  (Number.isInteger(v) && v >= min && v <= max) || `Tem de ser um inteiro entre ${min} e ${max}.`
const texto = (max) => (v) =>
  (typeof v === 'string' && v.trim() !== '' && v.length <= max) ||
  `É obrigatório e tem no máximo ${max} caracteres.`
const booleano = (v) => typeof v === 'boolean' || 'Tem de ser true ou false.'
const duracao = (v) =>
  (Number.isInteger(v) && v >= 30 && v <= 480 && v % 30 === 0) ||
  'Tem de ser múltiplo de 30, entre 30 e 480 minutos.'
// As horas alinham com os blocos de 30 minutos usados nas reservas.
const hora = (v) =>
  (typeof v === 'string' && /^([01]\d|2[0-3]):(00|30)(:00)?$/.test(v)) ||
  'Formato HH:MM, à hora certa ou à meia hora.'

const nullable = (regra) => (v) => v === null || regra(v)

export const regrasSpot = {
  localizacao: texto(255),
  longitude: (v) => (numero(v) && Math.abs(v) <= 180) || 'Tem de ser um número entre -180 e 180.',
  latitude: (v) => (numero(v) && Math.abs(v) <= 90) || 'Tem de ser um número entre -90 e 90.',
  abertura: hora,
  fecho: hora,
}
export const regrasLocais = {
  ruido_max_db: nullable(intervalo(30, 120)),
  duracao_max_min: nullable(duracao),
  observacoes: nullable(texto(500)),
  categorias_permitidas: (v) =>
    (Array.isArray(v) && v.every((id) => Number.isInteger(id) && id > 0)) ||
    'Tem de ser uma lista de IDs de categorias.',
}
export const regrasGlobais = {
  ruido_max_db: intervalo(30, 120),
  duracao_min_min: duracao,
  duracao_max_min: duracao,
  antecedencia_reserva_horas: intervalo(0, 720),
}
export const regrasCategoria = { nome_categoria: texto(255), ativa: booleano }
export const regraAtivo = { ativo: booleano }

// Devolve só os campos conhecidos. Com "obrigatorios", exige que venham todos.
export function validar(dados, regras, { obrigatorios = [] } = {}) {
  const errors = {}
  const limpos = {}
  for (const [campo, regra] of Object.entries(regras)) {
    if (dados?.[campo] === undefined) {
      if (obrigatorios.includes(campo)) errors[campo] = [`O campo ${campo} é obrigatório.`]
      continue
    }
    const resultado = regra(dados[campo])
    if (resultado === true) limpos[campo] = dados[campo]
    else errors[campo] = [resultado]
  }
  if (Object.keys(errors).length > 0) throw validationError(errors)
  if (Object.keys(limpos).length === 0 && obrigatorios.length === 0) {
    throw validationError({ geral: [`Campos aceites: ${Object.keys(regras).join(', ')}.`] })
  }
  return limpos
}
