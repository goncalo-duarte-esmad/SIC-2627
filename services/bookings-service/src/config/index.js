import { env } from '@spotlight/common'

export default {
  port: Number(env('PORT', '3003')),
  jwtPublicKey: env('JWT_PUBLIC_KEY'),
  internalKey: env('INTERNAL_API_KEY'),
  authUrl: env('AUTH_URL'),
  spotsUrl: env('SPOTS_URL'),
}
