// Corre todos os testes unitários e de integração.
//   npm run test:unit          sem infraestrutura
//   npm run test:integration   cria e remove um MySQL e um RabbitMQ descartáveis (precisa do Docker)
import { execFileSync, spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const raiz = fileURLToPath(new URL('../../', import.meta.url))
const tipo = process.argv[2]
if (!['unit', 'integration'].includes(tipo)) throw new Error('Indica "unit" ou "integration".')
const unitarios = tipo === 'unit'

const inspections = path.join(raiz, 'services', 'inspections-service')
const venv = ['.venv/Scripts/python.exe', '.venv/bin/python']
  .map((p) => path.join(inspections, p))
  .find(existsSync)
const python = process.env.PYTHON ?? venv ?? 'python'

const compose = (...args) =>
  execFileSync('docker', ['compose', '-f', 'infra/compose.teste.yml', ...args], {
    cwd: raiz,
    stdio: ['ignore', 'inherit', 'inherit'],
  })

function correr(nome, programa, args, cwd) {
  return new Promise((resolve) => {
    let saida = ''
    const processo = spawn(programa, args, {
      cwd,
      env: {
        ...process.env,
        TEST_DB_HOST: '127.0.0.1',
        TEST_DB_PORT: '3399',
        TEST_DB_USER: 'root',
        TEST_DB_PASSWORD: 'teste',
        TEST_DB_NAME: `teste_${nome}`,
        ...(!unitarios && { TEST_RABBITMQ_URL: 'amqp://teste:teste@127.0.0.1:5699' }),
      },
    })
    processo.stdout.on('data', (d) => (saida += d))
    processo.stderr.on('data', (d) => (saida += d))
    const fim = (ok) => {
      console.log(`\n===== ${nome}: ${ok ? 'passou' : 'FALHOU'} =====\n${saida.trim()}`)
      resolve(ok)
    }
    processo.on('error', (e) => {
      saida += e.message
      fim(false)
    })
    processo.on('close', (codigo) => fim(codigo === 0))
  })
}

const servico = (nome) => path.join(raiz, 'services', `${nome}-service`)
// Um ficheiro de cada vez em cada serviço: partilham a base de dados.
const node = (nome, pasta, dir) =>
  correr(nome, process.execPath, ['--test', '--test-concurrency=1', '--test-reporter=spec', `${dir}/*.test.js`], pasta)
const pytest = () => correr('inspections', python, ['-m', 'pytest', '-q', `tests/${tipo}`], inspections)

let resultados
try {
  if (!unitarios) {
    compose('up', '-d', '--wait', '--quiet-pull')
    const sql = ['auth', 'spots', 'bookings', 'inspections']
      .map((n) => `DROP DATABASE IF EXISTS teste_${n}; CREATE DATABASE teste_${n};`)
      .join(' ')
    compose('exec', '-T', '-e', 'MYSQL_PWD=teste', 'mysql', 'mysql', '-uroot', '-e', sql)
  }
  resultados = await Promise.all([
    ...(unitarios ? [node('common', path.join(raiz, 'packages', 'common'), 'test')] : []),
    ...['auth', 'spots', 'bookings'].map((n) => node(n, servico(n), `test/${tipo}`)),
    pytest(),
  ])
} finally {
  if (!unitarios) compose('down', '-v')
}
process.exitCode = resultados.every(Boolean) ? 0 : 1
