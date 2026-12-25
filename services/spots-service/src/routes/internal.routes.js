import { Router } from 'express'
import { validateIdParam } from '@spotlight/common'
import { requireInternalKey } from '../config/security.js'
import * as categoria from '../controllers/categoria.controller.js'
import * as regra from '../controllers/regra.controller.js'

const router = Router()
router.param('id', validateIdParam)
router.use(requireInternalKey)

router.get('/categorias/:id', categoria.obter)
router.get('/spots/:id/regras', regra.contratoInterno)

export default router
