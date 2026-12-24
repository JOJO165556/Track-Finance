import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Icon } from '@iconify/react'
import { toast } from 'sonner'
import { useUserId, useFinanceData } from '../hooks/useFinance'
import {
  computeBalancesAllTime, computeWeekBudget, incomeUnallocated, totalUnallocated,
} from '../lib/finance'
import {
  addAllocation, addContribution, addEnvelope, addLabel, addTransfer,
  deleteAllocation, deleteEnvelope, deleteExpense, deleteIncome, deleteLabel, deleteTransfer,
  updateAllocation, updateTransfer,
} from '../lib/repository'
import { dayHeading, formatDate, formatFCFA, localISODate, parseAmountFCFA, todayISO, weekBounds } from '../lib/format'
import { downloadCSV, toCSV, type CsvColumn } from '../lib/csv'
import {
  Button, Card, CardTitle, ConfirmDialog, EmptyState, Field, Input, Modal, ProgressBar, Select, Stat,
} from '../components/ui'
import { TransactionForm } from '../components/TransactionForm'
import type { Allocation, Envelope, EnvelopeType, Expense, Income, Label, Transfer } from '../lib/types'

type Tab = 'revenus' | 'enveloppes' | 'historique'
type Kind = 'all' | 'income' | 'expense' | 'transfer'
type Period = 'today' | 'week' | 'month' | 'all'

type ConfirmTarget =
  | { kind: 'envelope'; id: string; label: string }
  | { kind: 'transfer'; id: string; label: string }
  | { kind: 'allocation'; id: string; label: string }
  | { kind: 'income'; id: string; label: string }
  | { kind: 'expense'; id: string; label: string }

interface HistoryRow {
  id: string
  kind: Exclude<Kind, 'all'>
  date: string
  label: string
  detail: string
  amount: number
  signed: 'pos' | 'neg' | 'neutral'
  income?: Income
  expense?: Expense
}

const ENVELOPE_COLORS = ['#2545D4', '#1E6B4F', '#B07A1E', '#C2492B', '#6B4FA0', '#0E7490']
const ENVELOPE_ICONS = ['lucide:shopping-basket', 'lucide:bus', 'lucide:umbrella', 'lucide:piggy-bank', 'lucide:gift', 'lucide:wallet']
const AMOUNT_ERR = 'Entre un montant entier positif (ex. 1 500).'

const csvCols: CsvColumn[] = [
  { header: 'Date', value: (r) => String(r.date) },
  { header: 'Type', value: (r) => String(r.kind) },
  { header: 'Libellé', value: (r) => String(r.label) },
  { header: 'Détail', value: (r) => String(r.detail) },
  { header: 'Montant', value: (r) => String(r.amount) },
]

export function MonArgent() {
  const userId = useUserId()
  const { data, refresh } = useFinanceData(userId)
  const [searchParams, setSearchParams] = useSearchParams()
  const rawTab = searchParams.get('onglet')
  const tab: Tab = rawTab === 'enveloppes' || rawTab === 'historique' ? rawTab : 'revenus'
  const setTab = (next: Tab) => setSearchParams(next === 'revenus' ? {} : { onglet: next }, { replace: true })

  // Formulaires modaux Revenu / Dépense
  const [form, setForm] = useState<'income' | 'expense' | null>(null)
  const [editingTx, setEditingTx] = useState<{ income?: Income; expense?: Expense } | null>(null)

  // Répartition rapide (revenu → enveloppe ou projet)
  const [allocIncomeId, setAllocIncomeId] = useState('')
  const [allocTarget, setAllocTarget] = useState('') // "env:<id>" ou "proj:<id>"
  const [allocAmount, setAllocAmount] = useState('')
  const [allocErr, setAllocErr] = useState('')

  // Édition d'une répartition
  const [editingAlloc, setEditingAlloc] = useState<Allocation | null>(null)
  const [aEnvId, setAEnvId] = useState('')
  const [aAmount, setAAmount] = useState('')

  // Enveloppes & Transferts
  const [envOpen, setEnvOpen] = useState(false)
  const [newEnvName, setNewEnvName] = useState('')
  const [newEnvType, setNewEnvType] = useState<EnvelopeType>('autre')
  const [transferOpen, setTransferOpen] = useState(false)
  const [editingTransfer, setEditingTransfer] = useState<Transfer | null>(null)
  const [tFrom, setTFrom] = useState('')
  const [tTo, setTTo] = useState('')
  const [tAmount, setTAmount] = useState('')
  const [tReason, setTReason] = useState('')
  const [tDate, setTDate] = useState(todayISO())
  const [tErr, setTErr] = useState('')

  // Historique & libellés
  const [kind, setKind] = useState<Kind>('all')
  const [period, setPeriod] = useState<Period>('month')
  const [labelsOpen, setLabelsOpen] = useState(false)
  const [newLabel, setNewLabel] = useState('')
  const [newLabelKind, setNewLabelKind] = useState<'income_source' | 'expense_category'>('expense_category')

  // Suppression / busy
  const [confirm, setConfirm] = useState<ConfirmTarget | null>(null)
  const [busy, setBusy] = useState(false)

  const { start: ws, end: we } = weekBounds()
  const budget = useMemo(() => computeWeekBudget(data), [data])
  const unallocated = useMemo(() => totalUnallocated(data), [data])
  const envAvailable = useMemo(() => budget.envelopes.reduce((s, e) => s + e.balance, 0), [budget])
  const balancesAll = useMemo(() => {
    const m = new Map<string, number>()
    for (const b of computeBalancesAllTime(data)) m.set(b.envelope.id, b.balance)
    return m
  }, [data])

  const weekIncomes = useMemo(() => data.incomes.filter((i) => i.date >= ws && i.date <= we), [data.incomes, ws, we])
  // Un revenu ne peut jamais proposer plus que le solde réel de "Non réparti"
  const availableOnIncome = (incomeId: string) =>
    Math.max(0, Math.min(incomeUnallocated(data, incomeId), Math.max(0, unallocated)))
  const allocatableIncomes = useMemo(
    () => data.incomes.filter((i) => availableOnIncome(i.id) > 0),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data, unallocated],
  )
  const weekAllocations = useMemo(() => {
    const ids = new Set(weekIncomes.map((i) => i.id))
    return data.allocations.filter((a) => ids.has(a.income_id))
  }, [data.allocations, weekIncomes])

  const sourceName = (id: string | null) =>
    id === null ? 'Non réparti' : data.envelopes.find((e) => e.id === id)?.name ?? 'Enveloppe supprimée'

  // Répartir un revenu vers une enveloppe ou un projet
  const doAlloc = async () => {
    const amount = parseAmountFCFA(allocAmount)
    if (!allocIncomeId || !allocTarget || !amount) {
      setAllocErr(`Choisis un revenu, une destination et un montant. ${AMOUNT_ERR}`)
      return
    }
    const remaining = availableOnIncome(allocIncomeId)
    if (amount > remaining) {
      setAllocErr(`Il reste seulement ${formatFCFA(remaining)} disponible à répartir.`)
      return
    }
    setBusy(true); setAllocErr('')
    try {
      if (allocTarget.startsWith('env:')) {
        const envId = allocTarget.slice(4)
        await addAllocation({ income_id: allocIncomeId, envelope_id: envId, amount })
        toast.success('Argent placé dans l’enveloppe')
      } else if (allocTarget.startsWith('proj:')) {
        const projectId = allocTarget.slice(5)
        const inc = data.incomes.find((i) => i.id === allocIncomeId)
        await addContribution({
          project_id: projectId,
          from_envelope_id: null,
          amount,
          date: todayISO(),
          note: inc?.description || inc?.source || 'Répartition revenu',
        })
        toast.success('Argent transféré vers le projet')
      }
      setAllocAmount('')
      setAllocTarget('')
      refresh()
    } catch (err) {
      setAllocErr(err instanceof Error && err.message ? err.message : 'Impossible d’enregistrer cette répartition.')
      toast.error('Répartition impossible')
    } finally {
      setBusy(false)
    }
  }

  const openEditAlloc = (a: Allocation) => {
    setEditingAlloc(a)
    setAEnvId(a.envelope_id)
    setAAmount(String(a.amount))
  }

  const doEditAlloc = async () => {
    if (!editingAlloc) return
    const amount = parseAmountFCFA(aAmount)
    if (!aEnvId || !amount) { toast.error(AMOUNT_ERR); return }
    const remaining = incomeUnallocated(data, editingAlloc.income_id, editingAlloc.id)
    if (amount > remaining) {
      toast.error(`Il reste seulement ${formatFCFA(Math.max(0, remaining))} disponible sur ce revenu.`)
      return
    }
    // Empêche de mettre l'enveloppe d'origine en négatif si l'argent a déjà été dépensé
    const oldEnvBal = balancesAll.get(editingAlloc.envelope_id) ?? 0
    const delta = editingAlloc.envelope_id === aEnvId ? amount - Number(editingAlloc.amount) : -Number(editingAlloc.amount)
    if (oldEnvBal + delta < 0) {
      const minAllowed = Math.max(0, Number(editingAlloc.amount) - oldEnvBal)
      const oldName = sourceName(editingAlloc.envelope_id)
      toast.error(`Impossible : l’argent de « ${oldName} » a déjà été utilisé. Minimum : ${formatFCFA(minAllowed)}.`)
      return
    }
    setBusy(true)
    try {
      await updateAllocation(editingAlloc.id, { envelope_id: aEnvId, amount })
      setEditingAlloc(null)
      toast.success('Répartition modifiée')
      refresh()
    } catch {
      toast.error('Modification impossible')
    } finally {
      setBusy(false)
    }
  }

  // Enveloppes & Transferts
  const openTransfer = (t?: Transfer, prefillFrom?: string) => {
    setEditingTransfer(t ?? null)
    setTFrom(t ? (t.from_envelope_id ?? '') : (prefillFrom ?? ''))
    setTTo(t?.to_envelope_id ?? '')
    setTAmount(t ? String(t.amount) : '')
    setTReason(t?.reason ?? '')
    setTDate(t?.date ?? todayISO())
    setTErr('')
    setTransferOpen(true)
  }

  const doTransfer = async () => {
    const amount = parseAmountFCFA(tAmount)
    if (!tTo || !amount || (tFrom && tFrom === tTo)) {
      setTErr(`Choisis une source, une destination différente et un montant valide. ${AMOUNT_ERR}`)
      return
    }
    if (tFrom) {
      const own = editingTransfer && editingTransfer.from_envelope_id === tFrom ? Number(editingTransfer.amount) : 0
      const bal = (balancesAll.get(tFrom) ?? 0) + own
      if (amount > bal) {
        setTErr(`Pas assez d’argent dans « ${sourceName(tFrom)} » : ${formatFCFA(Math.max(0, bal))} disponible.`)
        return
      }
    } else {
      const own = editingTransfer && editingTransfer.from_envelope_id === null ? Number(editingTransfer.amount) : 0
      const bal = unallocated + own
      if (amount > bal) {
        setTErr(`Pas assez d’argent dans « Non réparti » : ${formatFCFA(Math.max(0, bal))} disponible.`)
        return
      }
    }
    setBusy(true); setTErr('')
    try {
      if (!editingTransfer && tTo.startsWith('proj:')) {
        const projectId = tTo.slice(5)
        await addContribution({
          project_id: projectId,
          from_envelope_id: tFrom || null,
          amount,
          date: tDate,
          note: tReason.trim() || `Depuis ${sourceName(tFrom || null)}`,
        })
        setTransferOpen(false)
        toast.success('Argent transféré vers le projet')
        refresh()
        return
      }
      const payload = {
        from_envelope_id: tFrom || null,
        to_envelope_id: tTo,
        amount,
        date: tDate,
        reason: tReason.trim(),
      }
      if (editingTransfer) await updateTransfer(editingTransfer.id, payload)
      else await addTransfer(payload)
      setTransferOpen(false); setEditingTransfer(null)
      toast.success(editingTransfer ? 'Transfert modifié' : 'Transfert effectué')
      refresh()
    } catch (err) {
      setTErr(err instanceof Error && err.message ? err.message : 'Impossible d’enregistrer le transfert.')
      toast.error('Transfert impossible')
    } finally {
      setBusy(false)
    }
  }

  const doNewEnvelope = async () => {
    if (!newEnvName.trim()) return
    setBusy(true)
    try {
      await addEnvelope({
        name: newEnvName.trim(),
        type: newEnvType,
        color: ENVELOPE_COLORS[data.envelopes.length % ENVELOPE_COLORS.length],
        icon: ENVELOPE_ICONS[data.envelopes.length % ENVELOPE_ICONS.length],
      })
      setNewEnvName(''); setNewEnvType('autre'); setEnvOpen(false)
      toast.success('Enveloppe créée')
      refresh()
    } catch {
      toast.error('Création impossible')
    } finally {
      setBusy(false)
    }
  }

  // Historique groupé par jour
  const rows = useMemo<HistoryRow[]>(() => {
    const now = new Date()
    const cutoff = period === 'today'
      ? todayISO()
      : period === 'week'
        ? localISODate(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6))
        : period === 'month'
          ? localISODate(new Date(now.getFullYear(), now.getMonth(), 1))
          : '0000-01-01'

    const incomes: HistoryRow[] = data.incomes
      .filter((i) => i.date >= cutoff)
      .map((i) => ({
        id: i.id,
        kind: 'income',
        date: i.date,
        amount: Number(i.amount),
        signed: 'pos',
        label: i.description || i.source || 'Revenu',
        detail: i.due_date ? `${i.source} · échéance ${formatDate(i.due_date)}` : i.source,
        income: i,
      }))
    const expenses: HistoryRow[] = data.expenses
      .filter((e) => e.status === 'realisee' && e.date >= cutoff)
      .map((e) => ({
        id: e.id,
        kind: 'expense',
        date: e.date,
        amount: -Number(e.amount),
        signed: 'neg',
        label: e.description || e.category || 'Dépense',
        detail: e.category && e.category !== e.description ? `${sourceName(e.envelope_id)} · ${e.category}` : sourceName(e.envelope_id),
        expense: e,
      }))
    const transfers: HistoryRow[] = data.transfers
      .filter((t) => t.date >= cutoff)
      .map((t) => ({
        id: t.id,
        kind: 'transfer',
        date: t.date,
        amount: Number(t.amount),
        signed: 'neutral',
        label: t.reason ? `Transfert · ${t.reason}` : 'Transfert',
        detail: `${sourceName(t.from_envelope_id)} → ${sourceName(t.to_envelope_id)}`,
      }))

    return [...incomes, ...expenses, ...transfers]
      .filter((r) => kind === 'all' || r.kind === kind)
      .sort((a, b) => b.date.localeCompare(a.date))
  }, [data, kind, period])

  const grouped = useMemo(() => {
    const map = new Map<string, { date: string; items: HistoryRow[]; net: number }>()
    for (const r of rows) {
      if (!map.has(r.date)) map.set(r.date, { date: r.date, items: [], net: 0 })
      const g = map.get(r.date)!
      g.items.push(r)
      if (r.kind === 'income') g.net += Math.abs(r.amount)
      else if (r.kind === 'expense' && r.expense?.status === 'realisee') g.net -= Math.abs(r.amount)
    }
    return Array.from(map.values()).sort((a, b) => b.date.localeCompare(a.date))
  }, [rows])

  const doConfirmDelete = async () => {
    if (!confirm) return
    if (confirm.kind === 'allocation') {
      const alloc = data.allocations.find((a) => a.id === confirm.id)
      if (alloc) {
        const bal = balancesAll.get(alloc.envelope_id) ?? 0
        if (bal - Number(alloc.amount) < 0) {
          toast.error(`Impossible de retirer : l’argent de « ${sourceName(alloc.envelope_id)} » a déjà été dépensé ou transféré.`)
          setConfirm(null)
          return
        }
      }
    }
    setBusy(true)
    try {
      if (confirm.kind === 'envelope') await deleteEnvelope(confirm.id)
      else if (confirm.kind === 'transfer') await deleteTransfer(confirm.id)
      else if (confirm.kind === 'allocation') await deleteAllocation(confirm.id)
      else if (confirm.kind === 'income') await deleteIncome(confirm.id)
      else await deleteExpense(confirm.id)
      toast.success('Supprimé')
      setConfirm(null)
      refresh()
    } catch {
      toast.error('Suppression impossible')
    } finally {
      setBusy(false)
    }
  }

  const addCustomLabel = async () => {
    const name = newLabel.trim()
    if (!name) return
    setBusy(true)
    try {
      await addLabel({ kind: newLabelKind, name })
      setNewLabel('')
      toast.success('Libellé ajouté')
      refresh()
    } catch {
      toast.error('Ajout impossible')
    } finally {
      setBusy(false)
    }
  }

  const customLabels = data.labels.filter((l) => l.kind === newLabelKind)
  const defaultLabels = newLabelKind === 'expense_category'
    ? ['Repas', 'Transport', 'Courses', 'Loisirs', 'Santé', 'Abonnement', 'Autre']
    : ['Salaire', 'Argent de poche', 'Don reçu', 'Cadeau', 'Remboursement', 'Autre']

  const confirmMessages: Record<ConfirmTarget['kind'], string> = {
    envelope: 'L’enveloppe et ses répartitions seront supprimées. Les dépenses restent dans l’historique.',
    transfer: 'Ce transfert sera retiré et l’argent retournera à sa source.',
    allocation: 'Cette répartition sera retirée et l’argent retournera dans « Non réparti ».',
    income: 'Ce revenu et ses répartitions associées seront supprimés.',
    expense: 'Cette dépense sera définitivement supprimée.',
  }

  return (
    <div className="space-y-6">
      {/* En-tête */}
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-[28px] sm:text-[32px] md:text-[36px] font-semibold tracking-tight">Mon argent</h1>
          <p className="text-[13px] text-ink-soft mt-1">Semaine du {formatDate(ws)} au {formatDate(we)}</p>
        </div>
        <div className="flex gap-2 w-full sm:w-auto">
          <Button variant="secondary" icon="lucide:plus" className="flex-1 sm:flex-none" onClick={() => { setEditingTx(null); setForm('income') }}>
            Revenu
          </Button>
          <Button icon="lucide:plus" className="flex-1 sm:flex-none" onClick={() => { setEditingTx(null); setForm('expense') }}>
            Dépense
          </Button>
        </div>
      </header>

      {/* Résumé simple */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        <Card>
          <Stat label="Non réparti" value={formatFCFA(unallocated)} tone={unallocated > 0 ? 'accent' : undefined} />
        </Card>
        <Card>
          <Stat label="Dans mes enveloppes" value={formatFCFA(envAvailable)} tone="income" />
        </Card>
        <Card className="col-span-2 sm:col-span-1">
          <Stat label="Dépensé" value={formatFCFA(budget.spentTotal)} tone="expense" />
        </Card>
      </div>

      {/* Onglets */}
      <div className="flex gap-1 bg-surface border border-border rounded-[10px] p-1 w-full sm:w-fit" role="tablist" aria-label="Sections de Mon argent">
        {([
          { id: 'revenus', label: 'Revenus & répartition' },
          { id: 'enveloppes', label: 'Enveloppes' },
          { id: 'historique', label: 'Historique' },
        ] as const).map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`pressable flex-1 sm:flex-none rounded-[7px] px-3.5 py-2 text-[13px] font-medium transition-colors ${
              tab === t.id ? 'bg-ink text-paper' : 'text-ink-soft hover:text-ink'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Onglet 1 : Revenus & Répartition */}
      {tab === 'revenus' && (
        <div className="space-y-5">
          <Card>
            <CardTitle>Répartir un revenu</CardTitle>
            {allocatableIncomes.length === 0 ? (
              <p className="text-[13.5px] text-ink-soft">
                Tout ton argent reçu est déjà réparti.{' '}
                <button onClick={() => { setEditingTx(null); setForm('income') }} className="text-accent font-medium hover:underline">
                  Ajouter un revenu
                </button>
              </p>
            ) : (
              <>
                <div className="grid grid-cols-1 md:grid-cols-[1.2fr_1.1fr_140px_auto] gap-3 items-end">
                  <Field label="Revenu à répartir">
                    <Select value={allocIncomeId} onChange={(e) => setAllocIncomeId(e.target.value)}>
                      <option value="">Choisir…</option>
                      {allocatableIncomes.map((i) => {
                        const rest = availableOnIncome(i.id)
                        return (
                          <option key={i.id} value={i.id}>
                            {i.description || i.source} ({formatFCFA(rest)} dispo)
                          </option>
                        )
                      })}
                    </Select>
                  </Field>
                  <Field label="Destination">
                    <Select value={allocTarget} onChange={(e) => setAllocTarget(e.target.value)}>
                      <option value="">Choisir…</option>
                      {data.envelopes.length > 0 && (
                        <optgroup label="Mes enveloppes">
                          {data.envelopes.map((env) => (
                            <option key={env.id} value={`env:${env.id}`}>{env.name}</option>
                          ))}
                        </optgroup>
                      )}
                      {data.projects.length > 0 && (
                        <optgroup label="Mes projets">
                          {data.projects.map((p) => (
                            <option key={p.id} value={`proj:${p.id}`}>{p.name}</option>
                          ))}
                        </optgroup>
                      )}
                    </Select>
                  </Field>
                  <Field label="Montant">
                    <Input inputMode="numeric" placeholder="0" value={allocAmount} onChange={(e) => setAllocAmount(e.target.value)} />
                  </Field>
                  <Button onClick={doAlloc} disabled={busy} className="w-full md:w-auto">Placer</Button>
                </div>
                {allocErr && <p role="alert" className="text-[13px] text-clay mt-3">{allocErr}</p>}
              </>
            )}

            {weekAllocations.length > 0 && (
              <div className="mt-5 border-t border-border pt-4">
                <p className="text-[12px] font-medium text-ink-faint mb-2">RÉPARTITIONS DE LA SEMAINE</p>
                <ul className="space-y-1.5">
                  {weekAllocations.map((a) => {
                    const inc = data.incomes.find((i) => i.id === a.income_id)
                    const env = data.envelopes.find((e) => e.id === a.envelope_id)
                    return (
                      <li key={a.id} className="flex items-center justify-between gap-2 text-[13.5px]">
                        <span className="text-ink-soft truncate">
                          {inc?.description || inc?.source || 'Revenu'} → {env?.name ?? 'enveloppe supprimée'}
                        </span>
                        <span className="flex items-center gap-1 shrink-0">
                          <span className="font-display tnum font-medium mr-1">{formatFCFA(Number(a.amount))}</span>
                          <button onClick={() => openEditAlloc(a)} className="pressable w-7 h-7 rounded-full flex items-center justify-center text-ink-faint hover:text-accent" aria-label="Modifier la répartition">
                            <Icon icon="lucide:pencil" width={13} height={13} aria-hidden="true" />
                          </button>
                          <button onClick={() => setConfirm({ kind: 'allocation', id: a.id, label: env?.name ?? 'Répartition' })} className="pressable w-7 h-7 rounded-full flex items-center justify-center text-ink-faint hover:text-clay" aria-label="Retirer la répartition">
                            <Icon icon="lucide:x" width={13} height={13} aria-hidden="true" />
                          </button>
                        </span>
                      </li>
                    )
                  })}
                </ul>
              </div>
            )}
          </Card>

          <Card>
            <CardTitle>Mes revenus</CardTitle>
            {data.incomes.length === 0 ? (
              <EmptyState icon="lucide:arrow-down-left" title="Aucun revenu" hint="Ajoute ton premier revenu pour commencer à répartir." />
            ) : (
              <ul className="divide-y divide-border">
                {data.incomes.slice(0, 12).map((inc) => {
                  const rest = availableOnIncome(inc.id)
                  return (
                    <li key={inc.id} className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                      <div className="min-w-0">
                        <p className="text-[14px] font-medium truncate">{inc.description || inc.source}</p>
                        <p className="text-[12px] text-ink-faint">
                          Reçu le {formatDate(inc.date)}
                          {inc.due_date ? ` · Échéance ${formatDate(inc.due_date)}` : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-3 ml-auto shrink-0">
                        <div className="text-right">
                          <p className="font-display text-[15px] font-semibold tnum text-income">{formatFCFA(Number(inc.amount))}</p>
                          <p className={`text-[11.5px] tnum ${rest > 0 ? 'text-ochre font-medium' : 'text-ink-faint'}`}>
                            {rest > 0 ? `${formatFCFA(rest)} à répartir` : 'Tout réparti'}
                          </p>
                        </div>
                        <button onClick={() => { setEditingTx({ income: inc }); setForm('income') }} aria-label="Modifier le revenu" className="pressable w-8 h-8 rounded-full flex items-center justify-center text-ink-faint hover:text-accent hover:bg-accent/10">
                          <Icon icon="lucide:pencil" width={14} height={14} aria-hidden="true" />
                        </button>
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
          </Card>
        </div>
      )}

      {/* Onglet 2 : Enveloppes & Transferts */}
      {tab === 'enveloppes' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-[19px] font-semibold">Mes enveloppes</h2>
            <div className="flex gap-2">
              <Button variant="secondary" icon="lucide:plus" onClick={() => setEnvOpen(true)}>Enveloppe</Button>
              <Button icon="lucide:repeat" onClick={() => openTransfer()}>Transférer</Button>
            </div>
          </div>

          {budget.envelopes.length === 0 ? (
            <Card><EmptyState icon="lucide:wallet" title="Aucune enveloppe" hint="Crée une enveloppe pour ranger ton budget." action={<Button onClick={() => setEnvOpen(true)}>Créer une enveloppe</Button>} /></Card>
          ) : (
            <div className="grid sm:grid-cols-2 gap-3">
              {budget.envelopes.map((eb) => (
                <Card key={eb.envelope.id} className="!p-4">
                  <div className="flex items-start justify-between mb-3">
                    <div className="flex items-center gap-2.5">
                      <span className="w-9 h-9 rounded-[8px] flex items-center justify-center" style={{ backgroundColor: eb.envelope.color + '1A', color: eb.envelope.color }}>
                        <Icon icon={eb.envelope.icon || 'lucide:wallet'} width={18} height={18} aria-hidden="true" />
                      </span>
                      <p className="text-[15px] font-semibold">{eb.envelope.name}</p>
                    </div>
                    <div className="flex items-center gap-1">
                      <button onClick={() => openTransfer(undefined, eb.envelope.id)} aria-label={`Transférer depuis ${eb.envelope.name}`} className="pressable w-8 h-8 rounded-full flex items-center justify-center text-ink-faint hover:text-accent">
                        <Icon icon="lucide:repeat" width={14} height={14} aria-hidden="true" />
                      </button>
                      <button onClick={() => setConfirm({ kind: 'envelope', id: eb.envelope.id, label: eb.envelope.name })} aria-label={`Supprimer ${eb.envelope.name}`} className="pressable w-8 h-8 rounded-full flex items-center justify-center text-ink-faint hover:text-clay">
                        <Icon icon="lucide:trash-2" width={14} height={14} aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                  <div className="flex items-end justify-between mb-1.5 gap-2">
                    <span className="font-display text-[19px] sm:text-[22px] font-semibold tnum">{formatFCFA(eb.balance)}</span>
                    <span className="text-[12px] text-ink-faint tnum">sur {formatFCFA(eb.allocated)}</span>
                  </div>
                  <ProgressBar value={eb.balance} max={eb.allocated || eb.spent} color={eb.envelope.color} label={`Solde ${eb.envelope.name}`} />
                  <p className="text-[12px] text-ink-soft mt-2">
                    Dépensé {formatFCFA(eb.spent)}
                    {eb.transferredIn > 0 && ` · +${formatFCFA(eb.transferredIn)} reçus`}
                    {eb.transferredOut > 0 && ` · −${formatFCFA(eb.transferredOut)} envoyés`}
                  </p>
                </Card>
              ))}
            </div>
          )}

          {data.transfers.length > 0 && (
            <Card>
              <CardTitle>Transferts récents</CardTitle>
              <ul className="space-y-2.5">
                {data.transfers.slice(0, 8).map((t) => (
                  <li key={t.id} className="flex items-center justify-between gap-2 text-[13.5px]">
                    <span className="text-ink-soft truncate">{sourceName(t.from_envelope_id)} → {sourceName(t.to_envelope_id)}{t.reason ? ` · ${t.reason}` : ''}</span>
                    <span className="flex items-center gap-1 shrink-0">
                      <span className="font-display tnum font-semibold mr-1">{formatFCFA(Number(t.amount))}</span>
                      <button onClick={() => openTransfer(t)} className="pressable w-7 h-7 rounded-full flex items-center justify-center text-ink-faint hover:text-accent" aria-label="Modifier le transfert">
                        <Icon icon="lucide:pencil" width={13} height={13} aria-hidden="true" />
                      </button>
                      <button onClick={() => setConfirm({ kind: 'transfer', id: t.id, label: `${sourceName(t.from_envelope_id)} → ${sourceName(t.to_envelope_id)}` })} className="pressable w-7 h-7 rounded-full flex items-center justify-center text-ink-faint hover:text-clay" aria-label="Supprimer le transfert">
                        <Icon icon="lucide:trash-2" width={13} height={13} aria-hidden="true" />
                      </button>
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      )}

      {/* Onglet 3 : Historique */}
      {tab === 'historique' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filtrer par type">
                {([
                  { value: 'all', label: 'Tout' },
                  { value: 'income', label: 'Revenus' },
                  { value: 'expense', label: 'Dépenses' },
                  { value: 'transfer', label: 'Transferts' },
                ] as const).map((c) => (
                  <button key={c.value} onClick={() => setKind(c.value)} aria-pressed={kind === c.value}
                    className={`pressable rounded-full px-3.5 py-1.5 text-[13px] font-medium border ${kind === c.value ? 'bg-ink text-paper border-ink' : 'bg-surface border-border text-ink-soft hover:border-ink-soft'}`}>
                    {c.label}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap gap-1" role="group" aria-label="Filtrer par période">
                {([
                  { value: 'today', label: 'Aujourd’hui' },
                  { value: 'week', label: '7 jours' },
                  { value: 'month', label: 'Ce mois' },
                  { value: 'all', label: 'Tout' },
                ] as const).map((p) => (
                  <button key={p.value} onClick={() => setPeriod(p.value)} aria-pressed={period === p.value}
                    className={`pressable rounded-full px-3 py-1.5 text-[12.5px] font-medium ${period === p.value ? 'text-accent bg-accent/10' : 'text-ink-faint hover:text-ink'}`}>
                    {p.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex gap-2">
              <Button variant="secondary" icon="lucide:tags" onClick={() => setLabelsOpen(true)}>Libellés</Button>
              <Button variant="secondary" icon="lucide:download" onClick={() => downloadCSV(`track-finance-${todayISO()}.csv`, toCSV(csvCols, rows as unknown as Record<string, unknown>[]))} disabled={rows.length === 0}>
                CSV
              </Button>
            </div>
          </div>

          <Card className="!p-0 overflow-hidden">
            {rows.length === 0 ? (
              <EmptyState icon="lucide:receipt" title="Aucune opération" hint="Tes revenus, dépenses et transferts apparaîtront ici." />
            ) : (
              <div>
                {grouped.map((group) => (
                  <section key={group.date} aria-label={dayHeading(group.date)}>
                    <div className="flex items-center justify-between px-4 sm:px-5 py-2 bg-paper/70 border-y border-border first:border-t-0">
                      <h2 className="text-[12px] font-semibold uppercase tracking-wide text-ink-soft">{dayHeading(group.date)}</h2>
                      <span className={`font-display text-[12.5px] font-semibold tnum ${group.net > 0 ? 'text-income' : group.net < 0 ? 'text-expense' : 'text-ink-faint'}`}>
                        {group.net > 0 ? '+' : group.net < 0 ? '−' : ''}{formatFCFA(Math.abs(group.net))}
                      </span>
                    </div>
                    <ul className="divide-y divide-border">
                      {group.items.map((r) => (
                        <li key={`${r.kind}-${r.id}`} className="flex flex-wrap sm:flex-nowrap items-center gap-x-3 gap-y-2 px-4 sm:px-5 py-3.5">
                          <div className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
                            r.signed === 'pos' ? 'bg-income/10 text-income' : r.signed === 'neg' ? 'bg-expense/10 text-expense' : 'bg-accent/10 text-accent'
                          }`}>
                            <Icon icon={r.kind === 'income' ? 'lucide:arrow-down-left' : r.kind === 'expense' ? 'lucide:arrow-up-right' : 'lucide:repeat'} width={17} height={17} aria-hidden="true" />
                          </div>
                          <div className="flex-1 min-w-[140px]">
                            <p className="text-[14px] font-medium truncate">{r.label}</p>
                            <p className="text-[12px] text-ink-faint truncate">{r.detail}</p>
                          </div>
                          <div className="flex items-center gap-1 ml-auto shrink-0">
                            <span className={`font-display text-[14.5px] sm:text-[15px] font-semibold tnum mr-1 ${r.signed === 'pos' ? 'text-income' : r.signed === 'neg' ? 'text-expense' : 'text-accent'}`}>
                              {r.signed === 'pos' ? '+' : r.signed === 'neg' ? '−' : ''}{formatFCFA(Math.abs(r.amount))}
                            </span>
                            {r.income || r.expense ? (
                              <button onClick={() => { if (r.income) { setEditingTx({ income: r.income }); setForm('income') } else if (r.expense) { setEditingTx({ expense: r.expense }); setForm('expense') } }} aria-label={`Modifier ${r.label}`} className="pressable w-8 h-8 rounded-full flex items-center justify-center text-ink-faint hover:text-accent hover:bg-accent/10 shrink-0">
                                <Icon icon="lucide:pencil" width={15} height={15} aria-hidden="true" />
                              </button>
                            ) : (
                              <span className="w-8 h-8 shrink-0" aria-hidden="true" />
                            )}
                            <button onClick={() => setConfirm({ kind: r.kind, id: r.id, label: r.label })} disabled={busy} aria-label={`Supprimer ${r.label}`} className="pressable w-8 h-8 rounded-full flex items-center justify-center text-ink-faint hover:text-clay hover:bg-clay/10">
                              <Icon icon="lucide:trash-2" width={15} height={15} aria-hidden="true" />
                            </button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  </section>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}

      {/* Modals */}
      {form && (
        <TransactionForm
          type={form}
          envelopes={data.envelopes}
          labels={data.labels}
          open
          onClose={() => { setForm(null); setEditingTx(null) }}
          onSaved={refresh}
          editIncome={editingTx?.income}
          editExpense={editingTx?.expense}
          balanceFor={(id) => balancesAll.get(id) ?? 0}
          unallocatedBalance={unallocated}
        />
      )}

      <Modal open={transferOpen} onClose={() => { setTransferOpen(false); setEditingTransfer(null) }} title={editingTransfer ? 'Modifier le transfert' : 'Transférer de l’argent'}>
        <div className="space-y-4">
          <p className="text-[13px] text-ink-soft">L’argent quitte une source précise pour aller dans une enveloppe. Ce n’est pas une dépense.</p>
          <Field label="Depuis">
            <Select value={tFrom} onChange={(e) => setTFrom(e.target.value)}>
              <option value="">Non réparti ({formatFCFA(Math.max(0, unallocated))} dispo)</option>
              {data.envelopes.map((env) => (
                <option key={env.id} value={env.id}>{env.name} ({formatFCFA(Math.max(0, balancesAll.get(env.id) ?? 0))} dispo)</option>
              ))}
            </Select>
          </Field>
          <Field label="Vers">
            <Select value={tTo} onChange={(e) => setTTo(e.target.value)}>
              <option value="">Choisir…</option>
              <optgroup label="Mes enveloppes">
                {data.envelopes.filter((e) => e.id !== tFrom).map((env) => (
                  <option key={env.id} value={env.id}>{env.name}</option>
                ))}
              </optgroup>
              {!editingTransfer && data.projects.length > 0 && (
                <optgroup label="Mes projets">
                  {data.projects.map((p) => (
                    <option key={p.id} value={`proj:${p.id}`}>{p.name}</option>
                  ))}
                </optgroup>
              )}
            </Select>
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Montant"><Input inputMode="numeric" value={tAmount} onChange={(e) => setTAmount(e.target.value)} placeholder="0" /></Field>
            <Field label="Date"><Input type="date" value={tDate} onChange={(e) => setTDate(e.target.value)} /></Field>
          </div>
          <Field label="Motif (optionnel)"><Input value={tReason} onChange={(e) => setTReason(e.target.value)} placeholder="ex. épargne de la semaine" /></Field>
          {tErr && <p role="alert" className="text-[13px] text-clay">{tErr}</p>}
          <Button className="w-full" onClick={doTransfer} disabled={busy}>{editingTransfer ? 'Enregistrer' : 'Transférer'}</Button>
        </div>
      </Modal>

      <Modal open={editingAlloc !== null} onClose={() => setEditingAlloc(null)} title="Modifier la répartition">
        <div className="space-y-4">
          <Field label="Enveloppe">
            <Select value={aEnvId} onChange={(e) => setAEnvId(e.target.value)}>
              {data.envelopes.map((env: Envelope) => <option key={env.id} value={env.id}>{env.name}</option>)}
            </Select>
          </Field>
          <Field label="Montant"><Input inputMode="numeric" value={aAmount} onChange={(e) => setAAmount(e.target.value)} /></Field>
          <Button className="w-full" onClick={doEditAlloc} disabled={busy}>Enregistrer</Button>
        </div>
      </Modal>

      <Modal open={envOpen} onClose={() => setEnvOpen(false)} title="Nouvelle enveloppe">
        <div className="space-y-4">
          <Field label="Nom">
            <Input value={newEnvName} onChange={(e) => setNewEnvName(e.target.value)} placeholder="ex. Sorties entre amis" autoFocus />
          </Field>
          <Field label="Type d’enveloppe">
            <Select value={newEnvType} onChange={(e) => setNewEnvType(e.target.value as EnvelopeType)}>
              <option value="quotidien">Quotidien</option>
              <option value="transport">Transport</option>
              <option value="imprevus">Imprévus</option>
              <option value="epargne">Épargne</option>
              <option value="projet">Projet</option>
              <option value="autre">Autre</option>
            </Select>
          </Field>
          <Button className="w-full" onClick={doNewEnvelope} disabled={busy || !newEnvName.trim()}>Créer l’enveloppe</Button>
        </div>
      </Modal>

      <Modal open={labelsOpen} onClose={() => setLabelsOpen(false)} title="Mes libellés">
        <div className="space-y-5">
          <div className="flex gap-1 bg-paper rounded-[8px] p-1">
            {(['expense_category', 'income_source'] as const).map((k) => (
              <button key={k} onClick={() => setNewLabelKind(k)}
                className={`pressable flex-1 rounded-[6px] py-1.5 text-[13px] font-medium ${newLabelKind === k ? 'bg-surface shadow-sm text-ink' : 'text-ink-soft'}`}>
                {k === 'expense_category' ? 'Catégories' : 'Origines'}
              </button>
            ))}
          </div>
          <div className="flex gap-2">
            <Input value={newLabel} onChange={(e) => setNewLabel(e.target.value)} placeholder="ex. Cinéma, Santé…" onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addCustomLabel() } }} />
            <Button onClick={addCustomLabel} disabled={busy || !newLabel.trim()} icon="lucide:plus" className="shrink-0">Ajouter</Button>
          </div>
          <div>
            <p className="text-[12px] font-medium text-ink-faint mb-2">SUGGÉRÉS</p>
            <div className="flex flex-wrap gap-1.5 mb-4">
              {defaultLabels.map((l) => <span key={l} className="rounded-full bg-paper border border-border px-3 py-1 text-[12.5px] text-ink-soft">{l}</span>)}
            </div>
            <p className="text-[12px] font-medium text-ink-faint mb-2">MES LIBELLÉS</p>
            {customLabels.length === 0 ? (
              <p className="text-[13px] text-ink-faint">Aucun libellé personnalisé.</p>
            ) : (
              <ul className="space-y-1.5">
                {customLabels.map((l: Label) => (
                  <li key={l.id} className="flex items-center justify-between rounded-[8px] border border-border px-3 py-2">
                    <span className="text-[14px]">{l.name}</span>
                    <button onClick={async () => { try { await deleteLabel(l.id); toast.success('Libellé supprimé'); refresh() } catch { toast.error('Suppression impossible') } }} className="pressable w-7 h-7 rounded-full flex items-center justify-center text-ink-faint hover:text-clay" aria-label="Supprimer">
                      <Icon icon="lucide:x" width={14} height={14} aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={confirm !== null}
        onClose={() => setConfirm(null)}
        onConfirm={doConfirmDelete}
        busy={busy}
        title="Confirmer la suppression ?"
        message={confirm ? `${confirm.label}. ${confirmMessages[confirm.kind]}` : ''}
      />
    </div>
  )
}
