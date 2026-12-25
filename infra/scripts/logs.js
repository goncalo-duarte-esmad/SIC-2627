// Junta e filtra os logs JSON de todos os serviços da stack, por ordem de tempo.
//   npm run logs -- --id <correlationId>
//   npm run logs -- --nivel 40 --desde 15m
//   npm run logs -- --servico bookings-service --evento reserva_criada --json
import { execFile } from 'node:child_process'
import { parseArgs, promisify } from 'node:util'

const { values: o } = parseArgs({
  options: {
    id: { type: 'string' },
    nivel: { type: 'string', default: '0' },
    evento: { type: 'string' },
    servico: { type: 'string' },
    desde: { type: 'string', default: '1h' },
    stack: { type: 'string', default: 'spotlight' },
    json: { type: 'boolean', default: false },
  },
})

const executar = promisify(execFile)
const docker = (...args) =>
  executar('docker', args, { maxBuffer: 256 * 1024 * 1024, timeout: 15_000 })

let tarefas
try {
  const { stdout } = await docker(
    'stack', 'ps', o.stack, '--no-trunc', '--format', '{{.ID}} {{.Name}}',
  )
  tarefas = stdout
    .trim()
    .split('\n')
    .map((l) => l.split(' '))
    .filter(([, nome]) => !o.servico || nome.startsWith(`${o.stack}_${o.servico}.`))
} catch (error) {
  console.error(error.stderr || error.message)
  process.exit(1)
}

// Lê réplica a réplica: "docker service logs <serviço>" pode ficar preso depois de uma réplica falhar.
const textos = []
async function ler() {
  for (let t = tarefas.pop(); t; t = tarefas.pop()) {
    try {
      const r = await docker('service', 'logs', '--raw', '--since', o.desde, t[0])
      textos.push(r.stdout, r.stderr)
    } catch (error) {
      textos.push(error.stdout ?? '')
      console.error(`Logs incompletos: ${t[1]}`) // ex.: a máquina dessa réplica está em baixo
    }
  }
}
await Promise.all(Array.from({ length: 8 }, ler))

const linhas = textos
  .flatMap((texto) => texto.split('\n'))
  .flatMap((texto) => {
    try {
      const linha = JSON.parse(texto)
      return linha?.service ? [linha] : []
    } catch {
      return [] // MySQL e mensagens de arranque não são JSON
    }
  })
  .filter(
    (l) =>
      (!o.id || l.correlationId === o.id) &&
      l.level >= Number(o.nivel) &&
      (!o.evento || l.evento === o.evento),
  )
  .sort((a, b) => Date.parse(a.time) - Date.parse(b.time))

const NIVEIS = { 20: 'DEBUG', 30: 'INFO', 40: 'WARN', 50: 'ERROR', 60: 'FATAL' }
for (const l of linhas) {
  if (o.json) {
    console.log(JSON.stringify(l))
    continue
  }
  const pedido = l.req && `${l.req.method} ${l.req.url} ${l.res?.statusCode ?? ''}`
  const causa = (texto) =>
    texto.split('\n').findLast((t) => /^[\w.]+(Error|Exception)\b/.test(t)) ?? texto
  const erro = l.err && (l.err.message ?? causa(l.err))
  const { evento, dependencia } = l
  const texto = [evento, pedido, !evento && !pedido && l.msg, dependencia, erro ?? l.erro]
  console.log(
    new Date(l.time).toISOString(),
    (NIVEIS[l.level] ?? l.level).padEnd(5),
    l.service.padEnd(19),
    (l.correlationId ?? '-').padEnd(36),
    texto.filter(Boolean).join(' | '),
  )
}
console.error(`${linhas.length} eventos`)
