import * as authService from '../services/auth.service.js'
import * as utilizadorService from '../services/utilizador.service.js'

export async function register(req, res) {
  const data = await utilizadorService.criarConta(req.body ?? {})
  res.status(201).json({ message: 'Utilizador registado com sucesso!', data })
}

export async function login(req, res) {
  const token = await authService.autenticar(req.body ?? {})
  res.json({ message: 'Login efetuado com sucesso!', token, token_type: 'Bearer' })
}
