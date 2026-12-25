import { Router } from 'express'
import { requireRole, validateIdParam } from '@spotlight/common'
import { verifyToken } from '../config/security.js'
import * as regra from '../controllers/regra.controller.js'
import * as c from '../controllers/spot.controller.js'

const router = Router()
const admin = [verifyToken, requireRole('admin')]
router.param('id', validateIdParam)

router.get('/', verifyToken, c.listar)
router.get('/:id', verifyToken, c.obter)
router.post('/', admin, c.criar)
router.patch('/:id', admin, c.atualizar)
router.delete('/:id', admin, c.desativar)

router.get('/:id/regras', verifyToken, regra.obterDoSpot)
router.put('/:id/regras', admin, regra.definirDoSpot)
router.delete('/:id/regras', admin, regra.removerDoSpot)

export default router
