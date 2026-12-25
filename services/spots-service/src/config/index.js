import { env } from '@spotlight/common'

export default {
  port: Number(env('PORT', '3002')),
  jwtPublicKey: env('JWT_PUBLIC_KEY'),
  internalKey: env('INTERNAL_API_KEY'),
}
