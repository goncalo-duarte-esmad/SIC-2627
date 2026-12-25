import { Router } from 'express'
import { requireRole } from '@spotlight/common'
import { verifyToken } from '../config/security.js'
import * as c from '../controllers/regra.controller.js'

export default Router()
  .get('/', verifyToken, c.obterGlobal)
  .patch('/', verifyToken, requireRole('admin'), c.atualizarGlobal)
