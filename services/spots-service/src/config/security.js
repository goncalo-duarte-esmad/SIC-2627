import { createRequireInternalKey, createVerifyToken } from '@spotlight/common'
import config from './index.js'

export const verifyToken = createVerifyToken(config.jwtPublicKey)
export const requireInternalKey = createRequireInternalKey(config.internalKey)
