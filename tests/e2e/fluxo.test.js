// Ponta a ponta, contra o sistema a correr. Pode repetir-se: usa contas e horários novos.
// Por omissão usa a stack do Swarm (gateway em localhost:3000 e passwords de infra/secrets).
// Sem gateway, indica AUTH_URL, SPOTS_URL, BOOKINGS_URL, INSPECTIONS_URL e as passwords dos .env.
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { test } from 'node:test'

const { env } = process
const GATEWAY = env.GATEWAY_URL ?? 'http://localhost:3000'
const AUTH = env.AUTH_URL ?? GATEWAY
const SPOTS = env.SPOTS_URL ?? GATEWAY
const BOOKINGS = env.BOOKINGS_URL ?? GATEWAY
const INSPECTIONS = env.INSPECTIONS_URL ?? GATEWAY
function segredo(variavel, nome) {
  const ficheiro = new URL(`../../infra/secrets/${nome}`, import.meta.url)
  return env[variavel] ?? (existsSync(ficheiro) ? readFileSync(ficheiro, 'utf8').trim() : '')
}
const ADMIN = [env.ADMIN_EMAIL ?? 'admin@spotlight.local', segredo('ADMIN_PASSWORD', 'admin_password')]
const FISCAL = ['fiscal@demo.local', segredo('SEED_DEMO_PASSWORD', 'demo_password')]

async function api(method, url, { token, body, esperado = 200 } = {}) {
  const resposta = await fetch(url, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token && { Authorization: `Bearer ${token}` }),
    },
    body: body && JSON.stringify(body),
  })
  const json = await resposta.json()
  assert.equal(resposta.status, esperado, `${method} ${url}: ${JSON.stringify(json)}`)
  return json
}
const login = async (email, password) =>
  (await api('POST', `${AUTH}/api/auth/login`, { body: { email, password } })).token
const dia = (n) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10)

// Notificações e auditoria podem chegar por eventos, um pouco depois da resposta.
async function ate(condicao, descricao) {
  for (let i = 0; i < 40; i++) {
    if (await condicao()) return
    await new Promise((r) => setTimeout(r, 500))
  }
  assert.fail(`não aconteceu em 20 s: ${descricao}`)
}
let artistaDoTeste

test('do registo à penalização', async () => {
  const nome = `e2e${Date.now()}`
  const conta = { email: `${nome}@teste.pt`, password: 'segredo1', nome_utilizador: nome }
  const admin = await login(...ADMIN)
  const fiscal = await login(...FISCAL)

  // Registo e licença: o auth valida a categoria no spots
  await api('POST', `${AUTH}/api/auth/register`, { body: conta, esperado: 201 })
  const licenca = { numero_licenca: `LIC-${nome}`, validade_licenca: dia(700), categoria_id: 1 }
  const pedido = await api('POST', `${AUTH}/api/artistas`, {
    token: await login(conta.email, conta.password), body: licenca, esperado: 201,
  })
  const { id_artista } = pedido.data
  artistaDoTeste = id_artista
  const artista = pedido.bearerToken

  // O mapa por GraphQL
  const { data } = await api('POST', `${SPOTS}/api/graphql`, {
    token: artista, body: { query: '{ spots { id_spot latitude longitude } }' },
  })
  const { id_spot } = data.spots[1]

  // Só reserva depois de a Autarquia aprovar
  const reserva = {
    id_spot, data_evento: dia(10 + Math.floor(Math.random() * 600)),
    hora_inicio: '15:00', hora_fim: '16:00',
  }
  const reservar = (esperado) =>
    api('POST', `${BOOKINGS}/api/reservas`, { token: artista, body: reserva, esperado })
  await reservar(403)
  await api('PATCH', `${AUTH}/api/artistas/${id_artista}/licenca`, {
    token: admin, body: { estado_licenca: 'aprovada' },
  })
  const { data: criada } = await reservar(201)
  await reservar(409)

  // Cancelar liberta o horário
  await api('DELETE', `${BOOKINGS}/api/reservas/${criada.id_reserva}`, { token: artista })
  await reservar(201)

  // Fiscalizar: a reserva não é agora, logo é irregular
  const { data: fiscalizacao } = await api('POST', `${INSPECTIONS}/api/fiscalizacoes`, {
    token: fiscal, body: { id_spot, id_artista }, esperado: 201,
  })
  assert.deepEqual(fiscalizacao.motivos, ['sem_reserva_ativa'])
  const { data: ocorrencia } = await api('POST', `${INSPECTIONS}/api/ocorrencias`, {
    token: fiscal, esperado: 201,
    body: {
      id_spot, id_fiscalizacao: fiscalizacao.id_fiscalizacao, descricao_ocorrencia: 'Sem reserva.',
    },
  })

  // Penalizar suspende a licença no auth, bloqueia reservas e notifica o artista
  const { data: penalizacao } = await api('POST', `${INSPECTIONS}/api/penalizacoes`, {
    token: fiscal, esperado: 201,
    body: {
      id_artista, tipo: 'suspensao', motivo: 'Atuação sem reserva.', suspensa_ate: dia(7),
      id_ocorrencia: ocorrencia.id_ocorrencia,
    },
  })
  assert.equal(penalizacao.estado, 'aplicada')
  reserva.hora_inicio = '17:00'
  reserva.hora_fim = '18:00'
  await reservar(403)
  await ate(async () => {
    const { data } = await api('GET', `${BOOKINGS}/api/notificacoes`, { token: artista })
    return data.some((n) => n.tipo === 'penalizacao')
  }, 'notificar a penalização')

  // A Autarquia pode levantar a suspensão
  await api('DELETE', `${AUTH}/api/artistas/${id_artista}/suspensao`, { token: admin })
  await reservar(201)

  // O relatório junta dados do bookings e do inspections
  const { data: relatorio } = await api(
    'GET', `${INSPECTIONS}/api/relatorios/utilizacao?de=${dia(-1)}&ate=${dia(700)}`, { token: admin },
  )
  const linha = relatorio.spots.find((s) => s.id_spot === id_spot)
  assert.ok(linha.reservas_ativas >= 2 && linha.ocorrencias >= 1)
})

// Só com a mensageria ligada: npm run test:e2e:mensageria
test('cada ação fica na auditoria', { skip: !env.E2E_MENSAGERIA && 'mensageria não pedida' }, async () => {
  const admin = await login(...ADMIN)
  const url = `${INSPECTIONS}/api/relatorios/auditoria?de=${dia(-1)}&ate=${dia(1)}&limite=500`
  const esperados = [
    'licenca.decidida', 'reserva.criada', 'reserva.cancelada', 'fiscalizacao.registada',
    'ocorrencia.registada', 'penalizacao.aplicada',
  ]
  await ate(async () => {
    const { data } = await api('GET', url, { token: admin })
    const doTeste = data.filter((e) => e.tipo === 'ocorrencia.registada' || e.dados.id_artista === artistaDoTeste)
    return esperados.every((tipo) => doTeste.some((e) => e.tipo === tipo))
  }, `registar ${esperados.join(', ')}`)
})
