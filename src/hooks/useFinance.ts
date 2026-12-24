import { useCallback } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchAll, readSnapshot, writeSnapshot, OfflineError } from '../lib/repository'
import { EMPTY_DATA } from '../lib/finance'
import type { FinanceData } from '../lib/finance'

import { db } from '../lib/neon'

/**
 * Session utilisateur : à n'appeler que lorsque neonConfigured === true
 * (hook inconditionnel : composant <AuthedApp> dédié, db non-null).
 */
export function useAuth() {
  return db!.auth.useSession()
}

/** ID stable de l'utilisateur connecté (claim JWT `sub` = user_id RLS). */
export function useUserId(): string | undefined {
  const { data: session } = useAuth()
  const u = session?.user as { id?: string; sub?: string } | undefined
  return (u?.id ?? u?.sub) as string | undefined
}

/** Prénom affiché dans la salutation (name Better Auth, sinon début d'email). */
export function useUserFirstName(): string {
  const { data: session } = useAuth()
  const u = session?.user as { name?: string; email?: string } | undefined
  const name = u?.name?.trim()
  if (name) return name.split(/\s+/)[0]
  return u?.email?.split('@')[0] ?? ''
}

export function useFinanceData(userId: string | undefined) {
  const qc = useQueryClient()

  const query = useQuery<FinanceData>({
    queryKey: ['finance', userId],
    queryFn: async () => {
      try {
        const data = await fetchAll()
        writeSnapshot(userId, data)
        return data
      } catch (e) {
        if (e instanceof OfflineError) {
          const snap = readSnapshot(userId)
          if (snap) return snap
        }
        throw e
      }
    },
    staleTime: 30_000,
    retry: 1,
    enabled: Boolean(userId),
  })

  const snapshot = readSnapshot(userId)
  const data = query.data ?? snapshot ?? EMPTY_DATA

  const refresh = useCallback(() => {
    qc.invalidateQueries({ queryKey: ['finance'] })
  }, [qc])

  return { data, isLoading: query.isLoading && !snapshot, error: query.error, refresh }
}
