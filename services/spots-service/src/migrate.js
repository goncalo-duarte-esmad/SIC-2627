import { runMigrations } from '@spotlight/common'
import logger from './config/logger.js'
import * as inicial from './migrations/001-inicial.js'
import { sequelize } from './models/index.js'
import { seed } from './seed.js'

await runMigrations({ sequelize, logger, migrations: [{ name: '001-inicial', ...inicial }], seed })
