import { Router } from 'express'
import { validateIdParam } from '@spotlight/common'
import { verifyToken } from '../config/security.js'
import * as c from '../controllers/seguidor.controller.js'

const router = Router()
router.param('id_artista', validateIdParam)

router.get('/', verifyToken, c.listar)
router.post('/', verifyToken, c.seguir)
router.delete('/:id_artista', verifyToken, c.deixarDeSeguir)

export default router
