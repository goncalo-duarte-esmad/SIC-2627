import { dataValida, validationError } from '@spotlight/common'

const texto = (v) => typeof v === 'string' && v.trim() !== ''

const regras = {
  email: (v) =>
    (texto(v) && /^[^\s@]+@[^\s@]+$/.test(v) && v.length <= 255) || 'O email é obrigatório e tem de ser válido.',
  // O bcrypt ignora o que passa dos 72 bytes.
  password: (v) =>
    (typeof v === 'string' && v.length >= 6 && Buffer.byteLength(v) <= 72) ||
    'A password deve ter pelo menos 6 caracteres (máximo 72 bytes).',
  nome_utilizador: (v) =>
    (texto(v) && v.length <= 255) || 'O campo nome_utilizador é obrigatório.',
  numero_telemovel: (v) =>
    /^\d{9}$/.test(String(v)) || 'O número de telemóvel tem de conter exatamente 9 dígitos numéricos.',
  numero_licenca: (v) =>
    (texto(v) && /^LIC-.+/.test(v) && v.length <= 255) ||
    'O número de licença é obrigatório e tem de começar por "LIC-".',
  validade_licenca: (v) =>
    dataValida(v) || 'A validade_licenca é obrigatória, no formato AAAA-MM-DD.',
  categoria_id: (v) =>
    (/^\d+$/.test(String(v)) && Number(v) > 0) || 'O campo categoria_id é obrigatório e numérico.',
}

// Valida os campos obrigatórios e os opcionais que tenham sido enviados.
export function validar(dados, obrigatorios, opcionais = []) {
  const errors = {}
  for (const campo of [...obrigatorios, ...opcionais.filter((c) => dados[c] !== undefined)]) {
    const resultado = regras[campo](dados[campo])
    if (resultado !== true) errors[campo] = [resultado]
  }
  if (Object.keys(errors).length > 0) throw validationError(errors)
}

// Os clientes enviam datas simples ou ISO completas; guarda-se só o dia.
export const soData = (v) => (typeof v === 'string' ? v.slice(0, 10) : v)
