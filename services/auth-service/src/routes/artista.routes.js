import { Router } from 'express'
import { requireRole, validateIdParam } from '@spotlight/common'
import { verifyToken } from '../config/security.js'
import * as c from '../controllers/artista.controller.js'

const router = Router()
const admin = [verifyToken, requireRole('admin')]
router.param('id_artista', validateIdParam)

router.get('/', c.listar)
router.get('/top', c.top)
router.post('/', verifyToken, requireRole('utilizador'), c.criar)
router.patch('/me', verifyToken, requireRole('artista'), c.atualizarMeu)

router.get('/:id_artista', c.obter)
router.patch('/:id_artista', admin, c.atualizar)
router.patch('/:id_artista/licenca', admin, c.decidirLicenca)
router.delete('/:id_artista/suspensao', admin, c.levantarSuspensao)
router.delete('/:id_artista', admin, c.remover)

export default router
