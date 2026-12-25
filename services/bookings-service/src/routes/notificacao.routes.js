import { Router } from 'express'
import { requireRole, validateIdParam } from '@spotlight/common'
import { verifyToken } from '../config/security.js'
import * as c from '../controllers/notificacao.controller.js'

const router = Router()
router.param('id', validateIdParam)
router.use(verifyToken, requireRole('artista'))

router.get('/', c.listar)
router.patch('/:id', c.marcar)
router.delete('/:id', c.remover)

export default router
