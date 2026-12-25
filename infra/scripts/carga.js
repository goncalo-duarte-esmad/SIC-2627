// Carga contínua de leituras através do gateway, para observar o efeito de escalas e falhas.
//   npm run carga -- --segundos 60 --ritmo 40
import { parseArgs } from 'node:util'

const { values: o } = parseArgs({
  options: {
    url: { type: 'string', default: 'http://localhost:3000' },
    segundos: { type: 'string', default: '30' },
    ritmo: { type: 'string', default: '40' }, // pedidos por segundo
  },
})
const caminhos = ['/api/categorias', '/api/artistas'] // spots-service e auth-service, com leitura à BD
const total = { pedidos: 0, falhas: 0 }
let intervalo = { ok: 0, falhas: {}, tempos: [] }

async function pedido(caminho) {
  const inicio = performance.now()
  let falha
  try {
    const r = await fetch(o.url + caminho, { signal: AbortSignal.timeout(20_000) })
    await r.text()
    if (!r.ok) falha = `${r.status} ${caminho}`
  } catch (error) {
    falha = `${error.cause?.code ?? error.name} ${caminho}`
  }
  total.pedidos++
  intervalo.tempos.push(performance.now() - inicio)
  if (falha) {
    total.falhas++
    intervalo.falhas[falha] = (intervalo.falhas[falha] ?? 0) + 1
  } else intervalo.ok++
}

function relatorio() {
  const { ok, falhas, tempos } = intervalo
  intervalo = { ok: 0, falhas: {}, tempos: [] }
  if (tempos.length === 0) return
  const p95 = tempos.sort((a, b) => a - b)[Math.ceil(tempos.length * 0.95) - 1]
  const erros = Object.entries(falhas).map(([k, n]) => `${n}x ${k}`)
  const hora = new Date().toISOString().slice(11, 19)
  console.log(`${hora}  ok ${ok}  p95 ${p95.toFixed(0)} ms  ${erros.join(', ') || 'sem falhas'}`)
}

const pendentes = new Set()
let n = 0
const emissor = setInterval(() => {
  const p = pedido(caminhos[n++ % caminhos.length]).finally(() => pendentes.delete(p))
  pendentes.add(p)
}, 1000 / Number(o.ritmo))
const relogio = setInterval(relatorio, 5000)

setTimeout(async () => {
  clearInterval(emissor)
  await Promise.all(pendentes)
  clearInterval(relogio)
  relatorio()
  console.log(`Total: ${total.pedidos} pedidos, ${total.falhas} falhas`)
}, Number(o.segundos) * 1000)
