const formatador = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Lisbon' })

// Dia atual em Portugal (YYYY-MM-DD), mesmo que o contentor corra em UTC.
export const hojeEmPortugal = () => formatador.format(new Date())

export function dataValida(valor) {
  if (typeof valor !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(valor)) return false
  const data = new Date(`${valor}T00:00:00Z`)
  return !Number.isNaN(data.getTime()) && data.toISOString().startsWith(valor)
}

const partes = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Lisbon',
  dateStyle: 'short',
  timeStyle: 'medium',
})

export function agoraEmPortugal(instante = new Date()) {
  const [data, hora] = partes.format(instante).split(' ')
  return { data, hora }
}

// Converte data e hora de Portugal num instante real, com a hora de verão tida em conta.
export function instanteEmPortugal(data, hora) {
  const pretendido = Date.parse(`${data}T${hora.slice(0, 5)}:00Z`)
  let instante = pretendido
  // A segunda volta acerta os casos em que o desvio muda entre as duas estimativas.
  for (let i = 0; i < 2; i++) {
    const local = agoraEmPortugal(new Date(instante))
    instante += pretendido - Date.parse(`${local.data}T${local.hora}Z`)
  }
  return new Date(instante)
}

export function paraMinutos(hora) {
  const [h, m] = hora.split(':').map(Number)
  return h * 60 + m
}

export const paraHora = (minutos) =>
  `${String(Math.floor(minutos / 60)).padStart(2, '0')}:${String(minutos % 60).padStart(2, '0')}:00`
