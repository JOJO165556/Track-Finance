// Snapshot localStorage : lecture instantanée + mode hors-ligne.
// Clé unique par utilisateur pour ne pas mélanger les comptes.

const KEY = 'track-finance-snapshot'

export interface Snapshot {
  userId: string
  savedAt: string
  data: {
    envelopes: unknown[]
    incomes: unknown[]
    expenses: unknown[]
    allocations: unknown[]
    transfers: unknown[]
    projects: unknown[]
    projectContributions: unknown[]
    labels: unknown[]
  }
}

export function saveSnapshot(userId: string, data: Snapshot['data']): void {
  try {
    const snap: Snapshot = { userId, savedAt: new Date().toISOString(), data }
    localStorage.setItem(KEY, JSON.stringify(snap))
  } catch {
    // quota dépassé : on ignore silencieusement
  }
}

export function clearSnapshot(): void {
  try {
    localStorage.removeItem(KEY)
  } catch {
    // ignore
  }
}

export function loadSnapshot(userId?: string): Snapshot | null {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return null
    const snap = JSON.parse(raw) as Snapshot
    if (userId && snap.userId !== userId) return null
    return snap
  } catch {
    return null
  }
}
