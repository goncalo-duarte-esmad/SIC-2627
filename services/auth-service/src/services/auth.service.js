import { Op } from 'sequelize'
import { unauthorizedError, validationError } from '@spotlight/common'
import logger from '../config/logger.js'
import { Utilizador } from '../models/index.js'
import { comparePassword, generateToken } from '../utils/credenciais.js'

export async function autenticar(dados) {
  const permitidos = ['email', 'nome_utilizador', 'password']
  if (Object.keys(dados).some((campo) => !permitidos.includes(campo))) {
    throw validationError({
      request: ['No login só é permitido enviar email (ou nome_utilizador) e password.'],
    })
  }
  const identificador = dados.email || dados.nome_utilizador
  if (typeof identificador !== 'string' || typeof dados.password !== 'string') {
    throw validationError({
      credentials: ['Email (ou nome_utilizador) e password são obrigatórios.'],
    })
  }

  const conta = await Utilizador.findOne({
    where: { [Op.or]: [{ email: identificador }, { nome_utilizador: identificador }] },
  })
  if (!conta || !(await comparePassword(dados.password, conta.password))) {
    logger.warn({ evento: 'login_falhado' }, 'credenciais inválidas')
    throw unauthorizedError('Credenciais de acesso inválidas.')
  }
  logger.info({ evento: 'login', id_utilizador: conta.id_utilizador }, 'login efetuado')
  return generateToken(conta)
}
