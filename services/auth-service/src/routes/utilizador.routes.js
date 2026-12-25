import { Router } from 'express'
import { requireRole, validateIdParam } from '@spotlight/common'
import { verifyToken } from '../config/security.js'
import { login, register } from '../controllers/auth.controller.js'
import * as c from '../controllers/utilizador.controller.js'

const router = Router()
const admin = [verifyToken, requireRole('admin')]
router.param('id', validateIdParam)

// Equivalentes a /auth/register e /auth/login: a web e o mobile atuais usam estes caminhos.
router.post('/', register)
router.post('/login', login)

router.get('/me', verifyToken, c.meuPerfil)
router.patch('/me', verifyToken, c.atualizarMeuPerfil)

router.get('/', admin, c.listar)
router.post('/contas', admin, c.criarInterna)
router.get('/:id', admin, c.obter)
router.patch('/:id', admin, c.atualizar)
router.patch('/:id/role', admin, c.mudarTipo)
router.delete('/:id', admin, c.remover)

export default router
