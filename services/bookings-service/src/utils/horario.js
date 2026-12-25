import { dataValida, paraHora, paraMinutos, validationError } from '@spotlight/common'

export const BLOCO = 30

export function validarHorario({ data_evento, hora_inicio, hora_fim }) {
  const errors = {}
  const hora = /^([01]\d|2[0-3]):(00|30)(:00)?$/
  if (!dataValida(data_evento)) errors.data_evento = ['Obrigatória, no formato AAAA-MM-DD.']
  for (const [campo, valor] of Object.entries({ hora_inicio, hora_fim })) {
    if (typeof valor !== 'string' || !hora.test(valor)) {
      errors[campo] = ['Obrigatória, em blocos de 30 minutos (HH:00 ou HH:30).']
    }
  }
  if (Object.keys(errors).length === 0 && paraMinutos(hora_inicio) >= paraMinutos(hora_fim)) {
    errors.hora_inicio = ['Tem de ser antes de hora_fim.']
  }
  if (Object.keys(errors).length > 0) throw validationError(errors)
}

// Por ordem crescente: reduz deadlocks entre reservas simultâneas.
export function blocosEntre(inicio, fim) {
  const blocos = []
  for (let m = paraMinutos(inicio); m < paraMinutos(fim); m += BLOCO) blocos.push(paraHora(m))
  return blocos
}
