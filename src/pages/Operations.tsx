import { useMemo, useState } from 'react'
import { Icon } from '@iconify/react'
import { toast } from 'sonner'
import { useUserId, useFinanceData } from '../hooks/useFinance'
import { addLabel, deleteExpense, deleteIncome, deleteLabel, deleteTransfer } from '../lib/repository'
import { computeBalancesAllTime } from '../lib/finance'
import { dayHeading, formatFCFA, localISODate, todayISO } from '../lib/format'
import { Button, Card, ConfirmDialog, EmptyState, Input, Modal } from '../components/ui'
import { TransactionForm } from '../components/TransactionForm'
import { downloadCSV, toCSV, type CsvColumn } from '../lib/csv'
import type { Expense, Income, Label, Transfer } from '../lib/types'

type Kind = 'all' | 'income' | 'expense' | 'transfer'
type Period = 'today' | 'week' | 'month' | 'all'

interface Row {
  id: string
  kind: Exclude<Kind, 'all'>
  date: string
  label: string
  detail: string
  amount: number // + revenu, - dépense, ± transfert
  signed: 'pos' | 'neg' | 'neutral'
  income?: Income
  expense?: Expense
}

const LEGACY_SOURCES: Record<string, string> = {
  salaire: 'Salaire', don: 'Don reçu', cadeau: 'Cadeau',
  remboursement: 'Remboursement', bonus: 'Prime / bonus', autre: 'Autre',
}

const csvCols: CsvColumn[] = [
  { header: 'Date', value: (r) => String(r.date) },
  { header: 'Type', value: (r) => String(r.kind) },
  { header: 'Libellé', value: (r) => String(r.label) },
  { header: 'Détail', value: (r) => String(r.detail) },
  { header: 'Montant', value: (r) => String(r.amount) },
]

export function Operations() {
  const userId = useUserId()
  const { data, refresh } = useFinanceData(userId)
  const [kind, setKind] = useState<Kind>('all')
  const [period, setPeriod] = useState<Period>('month')
  const [form, setForm] = useState<'income' | 'expense' | null>(null)
  const [editing, setEditing] = useState<{ income?: Income; expense?: Expense } | null>(null)
  const [labelsOpen, setLabelsOpen] = useState(false)
  const [newLabel, setNewLabel] = useState('')
  const [newLabelKind, setNewLabelKind] = useState<'income_source' | 'expense_category'>('expense_category')
  const [busy, setBusy] = useState(false)
  const [confirmRow, setConfirmRow] = useState<Row | null>(null)
  const balancesAll = useMemo(() => {
    const m = new Map<string, number>()
    for (const b of computeBalancesAllTime(data)) m.set(b.envelope.id, b.balance)
    return m
  }, [data])

  const rows = useMemo<Row[]>(() => {
    const now = new Date()
    const cutoff = period === 'today'
      ? todayISO()
      : period === 'week'
        ? localISODate(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6))
        : period === 'month'
          ? localISODate(new Date(now.getFullYear(), now.getMonth(), 1))
          : '0000-01-01'

    const incomes: Row[] = data.incomes
      .filter((i) => i.date >= cutoff)
      .map((i: Income) => ({
        id: i.id, kind: 'income', date: i.date, amount: Number(i.amount), signed: 'pos',
        label: i.description || i.source || 'Revenu',
        detail: LEGACY_SOURCES[i.source] ?? i.source,
        income: i,
      }))
    const expenses: Row[] = data.expenses
      .filter((e) => e.date >= cutoff)
      .map((e: Expense) => ({
        id: e.id, kind: 'expense', date: e.date, amount: -Number(e.amount), signed: 'neg',
        label: e.description || e.category || 'Dépense',
        detail: `${e.category} · ${e.status === 'prevue' ? 'prévue' : 'réelle'}`,
        expense: e,
      }))
    const transfers: Row[] = data.transfers
      .filter((t) => t.date >= cutoff)
      .map((t: Transfer) => {
        const from = data.envelopes.find((x) => x.id === t.from_envelope_id)?.name ?? 'hors enveloppe'
        const to = data.envelopes.find((x) => x.id === t.to_envelope_id)?.name ?? '?'
        return { id: t.id, kind: 'transfer', date: t.date, amount: Number(t.amount), signed: 'neutral', label: `Transfert · ${t.reason || 'mouvement'}`, detail: `${from} → ${to}` }
      })

    return [...incomes, ...expenses, ...transfers]
      .filter((r) => kind === 'all' || r.kind === kind)
      .sort((a, b) => b.date.localeCompare(a.date))
  }, [data, kind, period])

  // Regroupe les opérations par jour avec solde net quotidien
  const grouped = useMemo(() => {
    const map = new Map<string, { date: string; items: Row[]; net: number }>()
    for (const r of rows) {
      if (!map.has(r.date)) map.set(r.date, { date: r.date, items: [], net: 0 })
      const g = map.get(r.date)!
      g.items.push(r)
      if (r.kind === 'income') g.net += Math.abs(r.amount)
      else if (r.kind === 'expense' && r.expense?.status === 'realisee') g.net -= Math.abs(r.amount)
    }
    return Array.from(map.values()).sort((a, b) => b.date.localeCompare(a.date))
  }, [rows])

  const remove = async () => {
    if (!confirmRow) return
    setBusy(true)
    try {
      if (confirmRow.kind === 'income') await deleteIncome(confirmRow.id)
      else if (confirmRow.kind === 'expense') await deleteExpense(confirmRow.id)
      else await deleteTransfer(confirmRow.id)
      toast.success('Opération supprimée')
      setConfirmRow(null)
      refresh()
    } catch {
      toast.error('Suppression impossible')
    } finally {
      setBusy(false)
    }
  }

  const openEdit = (row: Row) => {
    if (row.income) { setEditing({ income: row.income }); setForm('income') }
    else if (row.expense) { setEditing({ expense: row.expense }); setForm('expense') }
  }

  const exportCsv = () => {
    downloadCSV(`track-finance-${todayISO()}.csv`, toCSV(csvCols, rows as unknown as Record<string, unknown>[]))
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
      toast.error('Libellé impossible à ajouter')
    } finally {
      setBusy(false)
    }
  }

  const chips: { value: Kind; label: string }[] = [
    { value: 'all', label: 'Tout' },
    { value: 'income', label: 'Revenus' },
    { value: 'expense', label: 'Dépenses' },
    { value: 'transfer', label: 'Transferts' },
  ]
  const periods: { value: Period; label: string }[] = [
    { value: 'today', label: 'Aujourd’hui' },
    { value: 'week', label: '7 jours' },
    { value: 'month', label: 'Ce mois' },
    { value: 'all', label: 'Tout' },
  ]

  const customLabels = data.labels.filter((l) => l.kind === newLabelKind)
  const defaultLabels = newLabelKind === 'expense_category'
    ? ['Repas', 'Transport', 'Courses', 'Loisirs', 'Santé', 'Abonnement', 'Autre']
    : ['Salaire', 'Don reçu', 'Cadeau', 'Remboursement', 'Prime / bonus', 'Autre']

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-[30px] md:text-[36px] font-semibold tracking-tight">Opérations</h1>
          <p className="text-[13px] text-ink-soft mt-1">{rows.length} opération{rows.length > 1 ? 's' : ''} sur la période</p>
        </div>
        <div className="flex gap-2 flex-wrap">
          <Button variant="secondary" icon="lucide:tags" onClick={() => setLabelsOpen(true)}>Libellés</Button>
          <Button variant="secondary" icon="lucide:download" onClick={exportCsv} disabled={rows.length === 0}>CSV</Button>
          <Button variant="secondary" icon="lucide:plus" onClick={() => { setEditing(null); setForm('income') }}>Revenu</Button>
          <Button icon="lucide:plus" onClick={() => { setEditing(null); setForm('expense') }}>Dépense</Button>
        </div>
      </header>

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filtrer par type">
          {chips.map((c) => (
            <button key={c.value} onClick={() => setKind(c.value)} aria-pressed={kind === c.value}
              className={`pressable rounded-full px-3.5 py-1.5 text-[13px] font-medium border transition-colors ${kind === c.value ? 'bg-ink text-paper border-ink' : 'bg-surface border-border text-ink-soft hover:border-ink-soft'}`}>
              {c.label}
            </button>
          ))}
        </div>
        <span className="w-px h-5 bg-border mx-1 hidden sm:block" aria-hidden="true" />
        <div className="flex flex-wrap gap-1" role="group" aria-label="Filtrer par période">
          {periods.map((p) => (
            <button key={p.value} onClick={() => setPeriod(p.value)} aria-pressed={period === p.value}
              className={`pressable rounded-full px-3 py-1.5 text-[12.5px] font-medium ${period === p.value ? 'text-accent bg-accent/10' : 'text-ink-faint hover:text-ink'}`}>
              {p.label}
            </button>
          ))}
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
                        <Icon
                          icon={r.kind === 'income' ? 'lucide:arrow-down-left' : r.kind === 'expense' ? 'lucide:arrow-up-right' : 'lucide:repeat'}
                          width={17} height={17} aria-hidden="true"
                        />
                      </div>
                      <div className="flex-1 min-w-[140px]">
                        <p className="text-[14px] font-medium truncate">{r.label}</p>
                        <p className="text-[12px] text-ink-faint truncate">{r.detail}</p>
                      </div>
                      <div className="flex items-center gap-1 ml-auto shrink-0">
                        <span className={`font-display text-[14.5px] sm:text-[15px] font-semibold tnum mr-1 ${r.signed === 'pos' ? 'text-income' : r.signed === 'neg' ? 'text-expense' : 'text-accent'}`}>
                          {r.signed === 'pos' ? '+' : r.signed === 'neg' ? '−' : ''}{formatFCFA(Math.abs(r.amount))}
                        </span>
                        {(r.income || r.expense) && (
                          <button onClick={() => openEdit(r)} aria-label={`Modifier ${r.label}`} className="pressable w-8 h-8 rounded-full flex items-center justify-center text-ink-faint hover:text-accent hover:bg-accent/10 shrink-0">
                            <Icon icon="lucide:pencil" width={15} height={15} aria-hidden="true" />
                          </button>
                        )}
                        <button onClick={() => setConfirmRow(r)} disabled={busy} aria-label={`Supprimer ${r.label}`} className="pressable w-8 h-8 rounded-full flex items-center justify-center text-ink-faint hover:text-clay hover:bg-clay/10 shrink-0">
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

      {/* Gestion des libellés */}
      <Modal open={labelsOpen} onClose={() => setLabelsOpen(false)} title="Tes libellés">
        <div className="space-y-5">
          <p className="text-[13px] text-ink-soft">Les libellés que tu ajoutes ici apparaissent dans les formulaires de revenu et de dépense.</p>
          <div className="flex gap-1 bg-paper rounded-[8px] p-1">
            {(['expense_category', 'income_source'] as const).map((k) => (
              <button key={k} onClick={() => setNewLabelKind(k)}
                className={`pressable flex-1 rounded-[6px] py-1.5 text-[13px] font-medium ${newLabelKind === k ? 'bg-surface shadow-sm text-ink' : 'text-ink-soft'}`}>
                {k === 'expense_category' ? 'Catégories de dépense' : 'Origines de revenu'}
              </button>
            ))}
          </div>
          <div className="flex gap-2">
            <Input value={newLabel} onChange={(e) => setNewLabel(e.target.value)} placeholder={newLabelKind === 'expense_category' ? 'ex. Cinéma, Santé…' : 'ex. Freelance, Pension…'} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addCustomLabel() } }} />
            <Button onClick={addCustomLabel} disabled={busy || !newLabel.trim()} icon="lucide:plus" className="shrink-0">Ajouter</Button>
          </div>
          <div>
            <p className="text-[12px] font-medium text-ink-faint mb-2">SUGGÉRÉS</p>
            <div className="flex flex-wrap gap-1.5 mb-4">
              {defaultLabels.map((l) => <span key={l} className="rounded-full bg-paper border border-border px-3 py-1 text-[12.5px] text-ink-soft">{l}</span>)}
            </div>
            <p className="text-[12px] font-medium text-ink-faint mb-2">TES LIBELLÉS</p>
            {customLabels.length === 0 ? (
              <p className="text-[13px] text-ink-faint">Aucun pour l’instant : tape un libellé ci-dessus.</p>
            ) : (
              <ul className="space-y-1.5">
                {customLabels.map((l: Label) => (
                  <li key={l.id} className="flex items-center justify-between rounded-[8px] border border-border px-3 py-2">
                    <span className="text-[14px]">{l.name}</span>
                    <button onClick={async () => { try { await deleteLabel(l.id); toast.success('Libellé supprimé'); refresh() } catch { toast.error('Suppression impossible') } }} className="pressable w-7 h-7 rounded-full flex items-center justify-center text-ink-faint hover:text-clay" aria-label="Supprimer">
                      <Icon icon="lucide:x" width={14} height={14} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </Modal>

      {form && (
        <TransactionForm
          type={form}
          envelopes={data.envelopes}
          labels={data.labels}
          open
          onClose={() => { setForm(null); setEditing(null) }}
          onSaved={refresh}
          editIncome={editing?.income}
          editExpense={editing?.expense}
          balanceFor={(id) => balancesAll.get(id) ?? 0}
        />
      )}

      <ConfirmDialog
        open={confirmRow !== null}
        onClose={() => setConfirmRow(null)}
        onConfirm={remove}
        busy={busy}
        title="Supprimer cette opération ?"
        message={confirmRow ? `${confirmRow.label} · ${formatFCFA(Math.abs(confirmRow.amount))}. Cette action est définitive.` : ''}
      />
    </div>
  )
}
