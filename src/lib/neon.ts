import { createClient } from '@neondatabase/neon-js'
import { BetterAuthReactAdapter } from '@neondatabase/neon-js/auth/react/adapters'

const dataApiUrl = import.meta.env.VITE_NEON_DATA_API_URL as string | undefined
const authUrl = import.meta.env.VITE_NEON_AUTH_URL as string | undefined

export const neonConfigured = Boolean(dataApiUrl && authUrl)

// Client non typé génériquement : les types métier vivent dans lib/types.ts
// et sont appliqués côté appels (PostgREST-like, .from().select()...).
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const db = neonConfigured
  ? createClient<any>({
      auth: {
        adapter: BetterAuthReactAdapter(),
        url: authUrl!,
      },
      dataApi: {
        url: dataApiUrl!,
      },
    })
  : null

export { BetterAuthReactAdapter }
