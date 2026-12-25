import { Router } from 'express'
import { login, register } from '../controllers/auth.controller.js'

export default Router().post('/register', register).post('/login', login)
