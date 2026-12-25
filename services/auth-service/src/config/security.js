import { createRequireInternalKey, createVerifyToken } from '@spotlight/common'
import config from './index.js'

export const verifyToken = createVerifyToken(config.jwt.publicKey)
export const requireInternalKey = createRequireInternalKey(config.internalKey)
