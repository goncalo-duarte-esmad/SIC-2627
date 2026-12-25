import assert from 'node:assert/strict'
import { mock, test } from 'node:test'

Object.assign(process.env, { DB_HOST: 'x', DB_NAME: 'x', DB_USER: 'x', DB_PASSWORD: 'x' })
const { Notificacao } = await import('../../src/models/index.js')
const { notificarArtista } = await import('../../src/consumers/notificacao.consumer.js')
const create = mock.method(Notificacao, 'create', async (n) => n)
const enviar = async (tipo, dados) => {
  await notificarArtista({ id: 'abc', tipo, dados: { id_artista: 1, ...dados } })
  return create.mock.calls.at(-1).arguments[0]
}

test('decisão sobre a licença: mensagem com o motivo', async () => {
  const n = await enviar('licenca.decidida', { estado_licenca: 'rejeitada', motivo: 'Documento ilegível' })
  assert.equal(n.mensagem, 'A tua licença foi rejeitada. Motivo: Documento ilegível')
  assert.equal(n.referencia, 'evento:abc')
})

test('penalização: usa a mesma referência do pedido REST, para não duplicar', async () => {
  const dados = { id_penalizacao: 3, tipo: 'suspensao', suspensa_ate: '2027-02-01', motivo: 'Ruído.' }
  const n = await enviar('penalizacao.aplicada', dados)
  assert.equal(n.mensagem, 'Licença suspensa até 2027-02-01. Ruído.')
  assert.equal(n.referencia, 'penalizacao:3')
})

test('evento desconhecido é um erro definitivo', async () => {
  await assert.rejects(enviar('outra.coisa', {}), { status: 400 })
})
