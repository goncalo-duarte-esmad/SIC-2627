import { Router } from 'express'
import { validateIdParam } from '@spotlight/common'
import { requireInternalKey } from '../config/security.js'
import * as c from '../controllers/artista.controller.js'

const router = Router()
router.param('id_artista', validateIdParam)
router.use(requireInternalKey)

router.get('/artistas/:id_artista/licenca', c.estadoLicenca)
router.put('/artistas/:id_artista/suspensao', c.suspender)

export default router
