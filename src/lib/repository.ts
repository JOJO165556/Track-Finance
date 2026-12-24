import { db, neonConfigured } from './neon'
import { loadSnapshot, saveSnapshot } from './cache'
import type { FinanceData } from './finance'
import { EMPTY_DATA } from './finance'
import type {
  Allocation, Envelope, Expense, Income, Label, Project, ProjectContribution, Transfer,
} from './types'

export class OfflineError extends Error {
  constructor() {
    super('Hors ligne : connexion à tes données impossible.')
    this.name = 'OfflineError'
  }
}

async function query<T>(table: string, orderCol?: string, ascending = false): Promise<T[]> {
  if (!neonConfigured || !db) throw new OfflineError()
  let q = db.from(table).select('*')
  if (orderCol) q = q.order(orderCol, { ascending })
  const { data, error } = await q
  if (error) throw new Error(error.message ?? `Erreur ${table}`)
  return (data ?? []) as T[]
}

async function insertRow<T>(table: string, row: Record<string, unknown>): Promise<T> {
  if (!neonConfigured || !db) throw new OfflineError()
  const { data, error } = await db.from(table).insert(row).select()
  if (error) throw new Error(error.message ?? `Erreur insert ${table}`)
  return (Array.isArray(data) ? data[0] : data) as T
}

async function updateRow<T>(table: string, id: string, patch: Record<string, unknown>): Promise<T> {
  if (!neonConfigured || !db) throw new OfflineError()
  const { data, error } = await db.from(table).update(patch).eq('id', id).select()
  if (error) throw new Error(error.message ?? `Erreur update ${table}`)
  return (Array.isArray(data) ? data[0] : data) as T
}

async function deleteRow(table: string, id: string): Promise<void> {
  if (!neonConfigured || !db) throw new OfflineError()
  const { error } = await db.from(table).delete().eq('id', id)
  if (error) throw new Error(error.message ?? `Erreur delete ${table}`)
}

// Lecture

export async function fetchAll(): Promise<FinanceData> {
  const [envelopes, incomes, expenses, allocations, transfers, projects, projectContributions, labels] =
    await Promise.all([
      query<Envelope>('envelopes', 'created_at'),
      query<Income>('incomes', 'date', false),
      query<Expense>('expenses', 'date', false),
      query<Allocation>('allocations', 'created_at'),
      query<Transfer>('transfers', 'date', false),
      query<Project>('projects', 'created_at'),
      query<ProjectContribution>('project_contributions', 'date', false),
      query<Label>('labels', 'created_at'),
    ])
  return { envelopes, incomes, expenses, allocations, transfers, projects, projectContributions, labels }
}

export function readSnapshot(userId?: string): FinanceData | null {
  const snap = loadSnapshot(userId)
  if (!snap) return null
  return {
    ...(snap.data as FinanceData),
    labels: Array.isArray(snap.data.labels) ? (snap.data.labels as Label[]) : [],
  }
}

export function writeSnapshot(userId: string | undefined, data: FinanceData): void {
  if (!userId) return
  saveSnapshot(userId, data as unknown as Parameters<typeof saveSnapshot>[1])
}

// Revenus

export function addIncome(row: Omit<Income, 'id' | 'user_id' | 'created_at'>) {
  return insertRow<Income>('incomes', row)
}
export function updateIncome(id: string, patch: Partial<Income>) {
  return updateRow<Income>('incomes', id, patch)
}
export function deleteIncome(id: string) {
  return deleteRow('incomes', id)
}

// Dépenses

export function addExpense(row: Omit<Expense, 'id' | 'user_id' | 'created_at'>) {
  return insertRow<Expense>('expenses', row)
}
export function updateExpense(id: string, patch: Partial<Expense>) {
  return updateRow<Expense>('expenses', id, patch)
}
export function deleteExpense(id: string) {
  return deleteRow('expenses', id)
}

// Enveloppes

export function addEnvelope(row: Omit<Envelope, 'id' | 'user_id' | 'created_at'>) {
  return insertRow<Envelope>('envelopes', row)
}
export function deleteEnvelope(id: string) {
  return deleteRow('envelopes', id)
}

// Allocations

export function addAllocation(row: Omit<Allocation, 'id' | 'user_id' | 'created_at'>) {
  return insertRow<Allocation>('allocations', row)
}
export function updateAllocation(id: string, patch: Partial<Allocation>) {
  return updateRow<Allocation>('allocations', id, patch)
}
export function deleteAllocation(id: string) {
  return deleteRow('allocations', id)
}

// Transferts

export function addTransfer(row: Omit<Transfer, 'id' | 'user_id' | 'created_at'>) {
  return insertRow<Transfer>('transfers', row)
}
export function updateTransfer(id: string, patch: Partial<Transfer>) {
  return updateRow<Transfer>('transfers', id, patch)
}
export function deleteTransfer(id: string) {
  return deleteRow('transfers', id)
}

// Projets

export function addProject(row: Omit<Project, 'id' | 'user_id' | 'created_at'>) {
  return insertRow<Project>('projects', row)
}
export function updateProject(id: string, patch: Partial<Project>) {
  return updateRow<Project>('projects', id, patch)
}
export function deleteProject(id: string) {
  return deleteRow('projects', id)
}

export function addContribution(row: Omit<ProjectContribution, 'id' | 'user_id' | 'created_at'>) {
  return insertRow<ProjectContribution>('project_contributions', row)
}
export function deleteContribution(id: string) {
  return deleteRow('project_contributions', id)
}

// Libellés

export function addLabel(row: Omit<Label, 'id' | 'user_id' | 'created_at'>) {
  return insertRow<Label>('labels', row)
}
export function deleteLabel(id: string) {
  return deleteRow('labels', id)
}

// Import / export

const TABLE_MAP = {
  envelopes: 'envelopes', incomes: 'incomes', expenses: 'expenses',
  allocations: 'allocations', transfers: 'transfers', projects: 'projects',
  projectContributions: 'project_contributions', labels: 'labels',
} as const

/**
 * Restaure un export JSON. Les lignes gardent leurs id d'origine pour
 * préserver les clés étrangères (allocations → revenus/enveloppes…).
 * Upsert : remplace si l'id existe déjà, insère sinon.
 */
export async function importAll(data: Partial<FinanceData>): Promise<void> {
  if (!neonConfigured || !db) throw new OfflineError()
  for (const [key, table] of Object.entries(TABLE_MAP)) {
    const rows = (data as Record<string, unknown[]>)[key]
    if (!Array.isArray(rows) || rows.length === 0) continue
    const clean = rows.map((r) => {
      const { user_id: _u, ...rest } = r as Record<string, unknown>
      return rest
    })
    const { error } = await db.from(table).upsert(clean)
    if (error) throw new Error(error.message ?? `Import ${table} échoué`)
  }
}

export { EMPTY_DATA }
