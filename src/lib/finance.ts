import type {
  Allocation,
  Envelope,
  EnvelopeBalance,
  EnvelopeType,
  Expense,
  Income,
  Label,
  Project,
  ProjectContribution,
  Transfer,
  WeekBudget,
} from './types'
import { localISODate, todayISO, weekBounds } from './format'

export interface FinanceData {
  envelopes: Envelope[]
  incomes: Income[]
  expenses: Expense[]
  allocations: Allocation[]
  transfers: Transfer[]
  projects: Project[]
  projectContributions: ProjectContribution[]
  labels: Label[]
}

export const EMPTY_DATA: FinanceData = {
  envelopes: [],
  incomes: [],
  expenses: [],
  allocations: [],
  transfers: [],
  projects: [],
  projectContributions: [],
  labels: [],
}

export const DEFAULT_ENVELOPES: { name: string; type: EnvelopeType; color: string; icon: string }[] = [
  { name: 'Dépenses quotidiennes', type: 'quotidien', color: '#2545D4', icon: 'lucide:shopping-basket' },
  { name: 'Transport', type: 'transport', color: '#1E6B4F', icon: 'lucide:bus' },
  { name: 'Imprévus', type: 'imprevus', color: '#B07A1E', icon: 'lucide:umbrella' },
  { name: 'Épargne', type: 'epargne', color: '#6B4FA0', icon: 'lucide:piggy-bank' },
]

/**
 * Solde d'une enveloppe sur une semaine donnée (lundi → dimanche).
 * alloué = allocations d'un revenu + transferts entrants
 * dépensé = dépenses réelles (status 'realisee')
 * Un transfert n'est JAMAIS une dépense : il déplace du budget entre enveloppes.
 */
export function computeBalances(data: FinanceData, weekStart?: string): EnvelopeBalance[] {
  const bounds = weekBounds()
  const ws = weekStart ?? bounds.start
  const we = weekStart ? addDays(weekStart, 6) : bounds.end
  const inWeek = (d: string) => d >= ws && d <= we

  return data.envelopes.map((envelope) => {
    const allocations = data.allocations.filter((a) => a.envelope_id === envelope.id && inWeek(data.incomes.find((i) => i.id === a.income_id)?.date ?? ''))
    const allocatedFromIncome = allocations.reduce((s, a) => s + Number(a.amount), 0)
    const transferredIn = data.transfers
      .filter((t) => t.to_envelope_id === envelope.id && inWeek(t.date))
      .reduce((s, t) => s + Number(t.amount), 0)
    const transferredOut =
      data.transfers
        .filter((t) => t.from_envelope_id === envelope.id && inWeek(t.date))
        .reduce((s, t) => s + Number(t.amount), 0) +
      data.projectContributions
        .filter((c) => c.from_envelope_id === envelope.id && inWeek(c.date))
        .reduce((s, c) => s + Number(c.amount), 0)
    const spent = data.expenses
      .filter((e) => e.envelope_id === envelope.id && e.status === 'realisee' && inWeek(e.date))
      .reduce((s, e) => s + Number(e.amount), 0)

    const allocated = allocatedFromIncome + transferredIn
    return {
      envelope,
      allocated,
      spent,
      transferredOut,
      transferredIn,
      balance: allocated - spent - transferredOut,
    }
  })
}

export function computeWeekBudget(data: FinanceData, weekStart?: string): WeekBudget {
  const { start, end } = weekBounds()
  const ws = weekStart ?? start
  const we = weekStart ? addDays(weekStart, 6) : end

  const incomesInWeek = data.incomes.filter((i) => i.date >= ws && i.date <= we)
  const incomeTotal = incomesInWeek.reduce((s, i) => s + Number(i.amount), 0)
  const incomeIds = new Set(incomesInWeek.map((i) => i.id))

  const allocatedTotal = data.allocations
    .filter((a) => incomeIds.has(a.income_id))
    .reduce((s, a) => s + Number(a.amount), 0)

  const spentTotal = data.expenses
    .filter((e) => e.status === 'realisee' && e.date >= ws && e.date <= we)
    .reduce((s, e) => s + Number(e.amount), 0)

  const envelopes = computeBalances(data, ws)

  return {
    weekStart: ws,
    weekEnd: we,
    incomeTotal,
    allocatedTotal,
    spentTotal,
    unallocated: incomeTotal - allocatedTotal,
    envelopes,
  }
}

function addDays(iso: string, n: number): string {
  const d = new Date(iso + 'T00:00:00Z')
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

/** Montant restant à répartir sur un revenu précis. */
export function incomeUnallocated(data: FinanceData, incomeId: string, excludeAllocationId?: string): number {
  const inc = data.incomes.find((i) => i.id === incomeId)
  if (!inc) return 0
  const used = data.allocations
    .filter((a) => a.income_id === incomeId && a.id !== excludeAllocationId)
    .reduce((s, a) => s + Number(a.amount), 0)
  return Number(inc.amount) - used
}

/**
 * Solde total du compte "Non réparti" (toutes périodes) :
 * + revenus totaux
 * - allocations vers les enveloppes
 * - transferts sortants depuis "Non réparti" (from_envelope_id === null)
 * - dépenses réelles payées depuis "Non réparti" (envelope_id === null)
 * L'argent quitte toujours un point précis pour un autre.
 */
export function totalUnallocated(data: FinanceData): number {
  const totalIncomes = data.incomes.reduce((s, i) => s + Number(i.amount), 0)
  const totalAllocated = data.allocations.reduce((s, a) => s + Number(a.amount), 0)
  const transfersFromUnallocated = data.transfers
    .filter((t) => t.from_envelope_id === null)
    .reduce((s, t) => s + Number(t.amount), 0)
  const expensesFromUnallocated = data.expenses
    .filter((e) => e.status === 'realisee' && e.envelope_id === null)
    .reduce((s, e) => s + Number(e.amount), 0)
  const projectContribsFromUnallocated = data.projectContributions
    .filter((c) => !c.from_envelope_id)
    .reduce((s, c) => s + Number(c.amount), 0)
  return totalIncomes - totalAllocated - transfersFromUnallocated - expensesFromUnallocated - projectContribsFromUnallocated
}

export interface DaySummary {
  date: string
  incomeTotal: number
  spentTotal: number
  plannedTotal: number
  net: number
  remainingDailyAllowance: number | null
  remainingDaysInWeek: number
  count: number
}

/** Résumé quotidien + budget journalier conseillé sur le reste de la semaine. */
export function computeDaySummary(data: FinanceData, dateISO?: string): DaySummary {
  const day = dateISO ?? todayISO()
  const incomes = data.incomes.filter((i) => i.date === day)
  const expensesReal = data.expenses.filter((e) => e.date === day && e.status === 'realisee')
  const expensesPlanned = data.expenses.filter((e) => e.date === day && e.status === 'prevue')

  const incomeTotal = incomes.reduce((s, i) => s + Number(i.amount), 0)
  const spentTotal = expensesReal.reduce((s, e) => s + Number(e.amount), 0)
  const plannedTotal = expensesPlanned.reduce((s, e) => s + Number(e.amount), 0)

  const { end } = weekBounds(new Date(day + 'T12:00:00'))
  const dayMs = new Date(day + 'T00:00:00Z').getTime()
  const endMs = new Date(end + 'T00:00:00Z').getTime()
  const remainingDaysInWeek = Math.max(1, Math.round((endMs - dayMs) / 86400000) + 1)

  const week = computeWeekBudget(data)
  // Enveloppes de dépense (hors épargne/projet) pour estimer le reste à dépenser / jour
  const spendableAvailable = week.envelopes
    .filter((eb) => eb.envelope.type !== 'epargne' && eb.envelope.type !== 'projet')
    .reduce((s, eb) => s + eb.balance, 0)
  const remainingDailyAllowance = spendableAvailable > 0
    ? Math.floor(spendableAvailable / remainingDaysInWeek)
    : week.envelopes.length > 0 ? 0 : null

  return {
    date: day,
    incomeTotal,
    spentTotal,
    plannedTotal,
    net: incomeTotal - spentTotal,
    remainingDailyAllowance,
    remainingDaysInWeek,
    count: incomes.length + expensesReal.length + expensesPlanned.length,
  }
}

/** Série quotidienne : revenus vs dépenses sur les N derniers jours. */
export function dailySeries(data: FinanceData, days = 14) {
  const out: { date: string; label: string; revenus: number; depenses: number }[] = []
  const today = new Date()
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i)
    const iso = localISODate(d)
    const revenus = data.incomes.filter((x) => x.date === iso).reduce((s, x) => s + Number(x.amount), 0)
    const depenses = data.expenses.filter((x) => x.status === 'realisee' && x.date === iso).reduce((s, x) => s + Number(x.amount), 0)
    out.push({ date: iso, label: `${iso.slice(8, 10)}/${iso.slice(5, 7)}`, revenus, depenses })
  }
  return out
}

/** Solde cumulé de l'épargne (enveloppe type 'epargne') toutes périodes. */
export function totalSavings(data: FinanceData): number {
  return computeBalancesAllTime(data).filter((e) => e.envelope.type === 'epargne').reduce((s, e) => s + e.balance, 0)
}

/** Soldes de toutes les enveloppes, toutes périodes (pour l'épargne). */
export function computeBalancesAllTime(data: FinanceData): EnvelopeBalance[] {
  return data.envelopes.map((envelope) => {
    const allocatedFromIncome = data.allocations
      .filter((a) => a.envelope_id === envelope.id)
      .reduce((s, a) => s + Number(a.amount), 0)
    const transferredIn = data.transfers
      .filter((t) => t.to_envelope_id === envelope.id)
      .reduce((s, t) => s + Number(t.amount), 0)
    const transferredOut =
      data.transfers
        .filter((t) => t.from_envelope_id === envelope.id)
        .reduce((s, t) => s + Number(t.amount), 0) +
      data.projectContributions
        .filter((c) => c.from_envelope_id === envelope.id)
        .reduce((s, c) => s + Number(c.amount), 0)
    const spent = data.expenses
      .filter((e) => e.envelope_id === envelope.id && e.status === 'realisee')
      .reduce((s, e) => s + Number(e.amount), 0)
    const allocated = allocatedFromIncome + transferredIn
    return { envelope, allocated, spent, transferredOut, transferredIn, balance: allocated - spent - transferredOut }
  })
}

export function projectProgress(data: FinanceData, projectId: string): { saved: number; target: number; pct: number } {
  const project = data.projects.find((p) => p.id === projectId)
  if (!project) return { saved: 0, target: 0, pct: 0 }
  const saved = data.projectContributions
    .filter((c) => c.project_id === projectId)
    .reduce((s, c) => s + Number(c.amount), 0)
  const target = Number(project.target_amount)
  return { saved, target, pct: target > 0 ? Math.min(100, (saved / target) * 100) : 0 }
}

/** Regroupe les dépenses réelles par catégorie pour un donut chart. */
export function expensesByCategory(data: FinanceData, startISO: string, endISO: string) {
  const map = new Map<string, number>()
  for (const e of data.expenses) {
    if (e.status !== 'realisee' || e.date < startISO || e.date > endISO) continue
    const env = data.envelopes.find((x) => x.id === e.envelope_id)
    const key = env?.name ?? e.category ?? 'Autre'
    map.set(key, (map.get(key) ?? 0) + Number(e.amount))
  }
  return Array.from(map.entries())
    .map(([name, value]) => ({ name, value }))
    .sort((a, b) => b.value - a.value)
}

/** Série hebdomadaire : revenus vs dépenses sur les N dernières semaines. */
export function weeklySeries(data: FinanceData, weeks = 8) {
  const out: { label: string; revenus: number; depenses: number }[] = []
  const today = new Date()
  for (let i = weeks - 1; i >= 0; i--) {
    const d = new Date(today)
    d.setDate(d.getDate() - i * 7)
    const { start, end } = weekBounds(d)
    const revenus = data.incomes.filter((x) => x.date >= start && x.date <= end).reduce((s, x) => s + Number(x.amount), 0)
    const depenses = data.expenses.filter((x) => x.status === 'realisee' && x.date >= start && x.date <= end).reduce((s, x) => s + Number(x.amount), 0)
    out.push({ label: start.slice(5).split('-').reverse().join('/'), revenus, depenses })
  }
  return out
}

/** Solde épargne cumulée à une date donnée (toutes enveloppes type 'epargne'). */
export function savingsBalanceAt(data: FinanceData, endISO: string): number {
  return data.envelopes
    .filter((e) => e.type === 'epargne')
    .reduce((s, env) => {
      const alloc = data.allocations
        .filter((a) => a.envelope_id === env.id)
        .filter((a) => (data.incomes.find((inc) => inc.id === a.income_id)?.date ?? '') <= endISO)
        .reduce((x, a) => x + Number(a.amount), 0)
      const tin = data.transfers.filter((t) => t.to_envelope_id === env.id && t.date <= endISO).reduce((x, t) => x + Number(t.amount), 0)
      const tout =
        data.transfers.filter((t) => t.from_envelope_id === env.id && t.date <= endISO).reduce((x, t) => x + Number(t.amount), 0) +
        data.projectContributions.filter((c) => c.from_envelope_id === env.id && c.date <= endISO).reduce((x, c) => x + Number(c.amount), 0)
      const spent = data.expenses.filter((e2) => e2.envelope_id === env.id && e2.status === 'realisee' && e2.date <= endISO).reduce((x, e2) => x + Number(e2.amount), 0)
      return s + alloc + tin - tout - spent
    }, 0)
}

/** Série d'évolution de l'épargne par semaine (cumulé). */
export function savingsSeries(data: FinanceData, weeks = 8) {
  const today = new Date()
  const pts: { label: string; epargne: number }[] = []
  for (let i = weeks - 1; i >= 0; i--) {
    const d = new Date(today)
    d.setDate(d.getDate() - i * 7)
    const { start, end } = weekBounds(d)
    const asOf = i === 0 ? todayISO() : end
    pts.push({ label: start.slice(5).split('-').reverse().join('/'), epargne: savingsBalanceAt(data, asOf) })
  }
  return pts
}
