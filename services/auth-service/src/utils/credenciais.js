import bcrypt from 'bcrypt'
import jwt from 'jsonwebtoken'
import { JWT_OPTIONS } from '@spotlight/common'
import config from '../config/index.js'

export const hashPassword = (password) => bcrypt.hash(password, 10)
export const comparePassword = (password, hash) => bcrypt.compare(password, hash)

export function generateToken(conta) {
  return jwt.sign(
    { email: conta.email, role: conta.tipo, id_artista: conta.id_artista ?? null },
    config.jwt.privateKey,
    {
      ...JWT_OPTIONS,
      algorithm: 'RS256',
      subject: String(conta.id_utilizador),
      expiresIn: config.jwt.expiresIn,
    },
  )
}
