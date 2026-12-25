import { Router } from 'express'
import { requireRole, validateIdParam } from '@spotlight/common'
import { verifyToken } from '../config/security.js'
import * as c from '../controllers/reserva.controller.js'

const router = Router()
const artista = requireRole('artista')
for (const nome of ['id', 'id_spot', 'id_artista']) router.param(nome, validateIdParam)
router.use(verifyToken)

router.get('/', c.listar)
router.post('/', artista, c.criar)
router.get('/disponibilidade', c.disponibilidade)

// Atalhos para os filtros de GET /, usados pela web e pelo mobile atuais.
router.get('/artista/me', artista, c.listarMinhas)
router.get('/artista/:id_artista', c.listarDoArtista)
router.get('/spot/:id_spot', c.listarDoSpot)

router.get('/:id', c.obter)
router.patch('/:id', artista, c.reagendar)
router.delete('/:id', requireRole('artista', 'admin'), c.cancelar)

export default router
