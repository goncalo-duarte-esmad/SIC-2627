import { readFileSync } from 'node:fs'

// Lê NOME ou, em alternativa, o ficheiro indicado em NOME_FILE (formato dos Docker secrets).
export function env(nome, predefinido) {
  const ficheiro = process.env[`${nome}_FILE`]
  if (ficheiro) return readFileSync(ficheiro, 'utf8').trim()
  const valor = process.env[nome] ?? predefinido
  if (valor === undefined) {
    throw new Error(`Configuração em falta: define ${nome} ou ${nome}_FILE.`)
  }
  return valor
}
