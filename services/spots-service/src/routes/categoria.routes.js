import { Router } from 'express'
import { requireRole, validateIdParam } from '@spotlight/common'
import { verifyToken } from '../config/security.js'
import * as c from '../controllers/categoria.controller.js'

const router = Router()
const admin = [verifyToken, requireRole('admin')]
router.param('id', validateIdParam)

router.get('/', c.listar)
router.get('/:id', c.obter)
router.post('/', admin, c.criar)
router.patch('/:id', admin, c.atualizar)
router.delete('/:id', admin, c.desativar)

export default router
