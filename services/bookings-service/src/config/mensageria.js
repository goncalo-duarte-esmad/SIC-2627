import { createMessaging } from '@spotlight/common'
import sequelize from './database.js'
import logger from './logger.js'

export default createMessaging({ origem: 'bookings-service', sequelize, logger })
