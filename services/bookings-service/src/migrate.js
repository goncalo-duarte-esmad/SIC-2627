import { migracaoOutbox, runMigrations } from '@spotlight/common'
import logger from './config/logger.js'
import * as inicial from './migrations/001-inicial.js'
import { sequelize } from './models/index.js'
import { seed } from './seed.js'

const migrations = [
  { name: '001-inicial', ...inicial },
  { name: '002-eventos', ...migracaoOutbox },
]
await runMigrations({ sequelize, logger, migrations, seed })
