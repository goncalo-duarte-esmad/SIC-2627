import { env } from '@spotlight/common'

export default {
  port: Number(env('PORT', '3001')),
  jwt: {
    privateKey: env('JWT_PRIVATE_KEY'),
    publicKey: env('JWT_PUBLIC_KEY'),
    expiresIn: env('JWT_EXPIRES_IN', '1d'),
  },
  internalKey: env('INTERNAL_API_KEY'),
  spotsUrl: env('SPOTS_URL'),
}
