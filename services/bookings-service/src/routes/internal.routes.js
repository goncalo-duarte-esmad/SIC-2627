import { Router } from 'express'
import { requireInternalKey } from '../config/security.js'
import * as notificacao from '../controllers/notificacao.controller.js'
import * as reserva from '../controllers/reserva.controller.js'

const router = Router()
router.use(requireInternalKey)

router.get('/reservas/ativa', reserva.reservaEmCurso)
router.get('/reservas/estatisticas', reserva.estatisticas)
router.post('/notificacoes', notificacao.registarExterna)

export default router
