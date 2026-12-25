import assert from 'node:assert/strict'
import { test } from 'node:test'
import { blocosEntre, validarHorario } from '../../src/utils/horario.js'

test('blocosEntre: intervalo aberto no fim, para reservas contíguas não colidirem', () => {
  assert.deepEqual(blocosEntre('15:00', '16:30'), ['15:00:00', '15:30:00', '16:00:00'])
  assert.deepEqual(blocosEntre('15:00', '15:00'), [])
})

test('validarHorario: datas reais, blocos de 30 minutos, início antes do fim', () => {
  const valido = { data_evento: '2027-02-28', hora_inicio: '15:00', hora_fim: '15:30' }
  assert.doesNotThrow(() => validarHorario(valido))
  for (const erro of [
    { data_evento: '2027-02-29' }, { hora_inicio: '15:15' }, { hora_inicio: '24:00' },
    { hora_fim: '15:00' }, { hora_inicio: undefined },
  ]) {
    assert.throws(() => validarHorario({ ...valido, ...erro }), { status: 400 }, JSON.stringify(erro))
  }
})
