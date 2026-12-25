// Gera em infra/secrets (fora do Git) tudo o que é segredo: chaves JWT, passwords e certificados.
// Nunca substitui um ficheiro existente. Para trocar um segredo, apaga o ficheiro e repete.
import { execFileSync } from 'node:child_process'
import { generateKeyPairSync, randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const raiz = fileURLToPath(new URL('../../', import.meta.url))
const dir = path.join(raiz, 'infra', 'secrets')
const em = (nome) => path.join(dir, nome)
mkdirSync(dir, { recursive: true })

function criar(nomes, gerar) {
  const existentes = nomes.filter((n) => existsSync(em(n)))
  if (existentes.length === nomes.length) return console.log(`mantido  ${nomes.join(', ')}`)
  if (existentes.length > 0) {
    throw new Error(`Par incompleto: existe ${existentes} mas falta o resto. Apaga-o e repete.`)
  }
  gerar()
  console.log(`criado   ${nomes.join(', ')}`)
}
const guardar = (nome, valor) => writeFileSync(em(nome), valor, { mode: 0o600 })

criar(['jwt_private.pem', 'jwt_public.pem'], () => {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  })
  guardar('jwt_private.pem', privateKey)
  guardar('jwt_public.pem', publicKey)
})
criar(['internal_api_key'], () => guardar('internal_api_key', randomBytes(32).toString('hex')))
for (const nome of [
  'db_root_password',
  'db_auth_password',
  'db_spots_password',
  'db_bookings_password',
  'db_inspections_password',
]) {
  criar([nome], () => guardar(nome, randomBytes(18).toString('base64url')))
}
// Contas de demonstração: passwords simples e públicas, iguais às do README. Fora de uma
// demonstração, define ADMIN_PASSWORD e DEMO_PASSWORD antes de correr este script.
criar(['admin_password'], () => guardar('admin_password', process.env.ADMIN_PASSWORD || 'admin2026'))
criar(['demo_password'], () => guardar('demo_password', process.env.DEMO_PASSWORD || 'demo2026'))

// Mensageria opcional: o utilizador do RabbitMQ e o endereço que os serviços usam.
criar(['rabbitmq_url', 'rabbitmq_utilizador.json'], () => {
  const name = 'spotlight'
  const password = randomBytes(18).toString('base64url')
  const tudo = { configure: '.*', write: '.*', read: '.*' }
  guardar('rabbitmq_url', `amqp://${name}:${password}@rabbitmq:5672`)
  guardar('rabbitmq_utilizador.json', JSON.stringify({
    users: [{ name, password, tags: ['administrator'] }],
    permissions: [{ user: name, vhost: '/', ...tudo }],
  }, null, 2))
})

// Certificados: uma CA própria que assina o do MySQL e o do gateway.
function openssl(...args) {
  const candidatos = ['openssl', 'C:/Program Files/Git/usr/bin/openssl.exe']
  for (const programa of candidatos) {
    try {
      return execFileSync(programa, args, { cwd: dir, stdio: ['ignore', 'ignore', 'pipe'] })
    } catch (error) {
      if (error.code !== 'ENOENT') throw error
    }
  }
  throw new Error('O openssl não foi encontrado. Vem com o Git para Windows.')
}
const chave = ['-newkey', 'rsa:2048', '-nodes']

criar(['ca.pem', 'ca-key.pem'], () => {
  openssl('req', '-x509', ...chave, '-days', '3650', '-subj', '/CN=SpotLight CA',
    '-addext', 'keyUsage=critical,keyCertSign,cRLSign', '-keyout', 'ca-key.pem', '-out', 'ca.pem')
})
function certificado(nome, hosts) {
  criar([`${nome}-cert.pem`, `${nome}-key.pem`], () => {
    writeFileSync(em(`${nome}.ext`), [
      'basicConstraints=CA:FALSE',
      'keyUsage=critical,digitalSignature,keyEncipherment',
      'extendedKeyUsage=serverAuth',
      `subjectAltName=${hosts.map((h) => (/^[\d.]+$/.test(h) ? `IP:${h}` : `DNS:${h}`)).join(',')}`,
    ].join('\n'))
    openssl('req', '-new', ...chave, '-subj', `/CN=${hosts[0]}`,
      '-keyout', `${nome}-key.pem`, '-out', `${nome}.csr`)
    openssl('x509', '-req', '-in', `${nome}.csr`, '-CA', 'ca.pem', '-CAkey', 'ca-key.pem',
      '-CAcreateserial', '-days', '825', '-extfile', `${nome}.ext`, '-out', `${nome}-cert.pem`)
  })
}
certificado('mysql', ['mysql', 'mysql-1', 'mysql-2', 'mysql-3'])
certificado('gateway', ['localhost', '127.0.0.1', ...(process.env.GATEWAY_HOSTS?.split(',') ?? [])])

// Environment do Postman já preenchido com as passwords desta instalação.
const modelo = path.join(raiz, 'docs', 'postman', 'spotlight.postman_environment.json')
if (existsSync(modelo)) {
  const ambiente = JSON.parse(readFileSync(modelo, 'utf8'))
  ambiente.name += ' (local)'
  const valores = { adminPassword: 'admin_password', demoPassword: 'demo_password' }
  for (const v of ambiente.values) {
    if (valores[v.key]) v.value = readFileSync(em(valores[v.key]), 'utf8')
  }
  guardar('spotlight-local.postman_environment.json', JSON.stringify(ambiente, null, 2))
  console.log('criado   spotlight-local.postman_environment.json')
}
