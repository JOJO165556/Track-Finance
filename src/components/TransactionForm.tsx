import { useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { Button, Field, Input, Modal, Select } from './ui'
import { addExpense, addIncome, addLabel, updateExpense, updateIncome } from '../lib/repository'
import { formatFCFA, parseAmountFCFA, todayISO } from '../lib/format'
import type { Envelope, Expense, Income, Label } from '../lib/types'

export const DEFAULT_SOURCES = ['Salaire', 'Argent de poche', 'Don reçu', 'Cadeau', 'Remboursement', 'Autre']
export const DEFAULT_CATEGORIES = ['Repas', 'Transport', 'Courses', 'Loisirs', 'Santé', 'Abonnement', 'Autre']

const SOURCE_KIND = 'income_source' as const
const CATEGORY_KIND = 'expense_category' as const

function suggestions(labels: Label[], kind: typeof SOURCE_KIND | typeof CATEGORY_KIND, defaults: string[]): string[] {
  const custom = labels.filter((l) => l.kind === kind).map((l) => l.name)
  return Array.from(new Set([...defaults, ...custom]))
}

function LabelInput({ value, onChange, options, placeholder }: {
  value: string; onChange: (v: string) => void; options: string[]; placeholder?: string
}) {
  const items = options
    .filter((o) => o.toLowerCase() !== value.trim().toLowerCase())
    .slice(0, 6)
  return (
    <div>
      <Input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        autoComplete="off"
      />
      {items.length > 0 && (
        <div className="flex flex-wrap gap-1.5 mt-2">
          {items.map((o) => (
            <button
              key={o}
              type="button"
              onClick={() => onChange(o)}
              className="pressable rounded-full border border-border bg-paper px-2.5 py-1 text-[12px] text-ink-soft hover:border-accent hover:text-accent"
            >
              {o}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

export function TransactionForm({
  open,
  onClose,
  type,
  envelopes,
  labels,
  onSaved,
  defaultDate,
  editIncome,
  editExpense,
  balanceFor,
  unallocatedBalance,
}: {
  open: boolean
  onClose: () => void
  type: 'income' | 'expense'
  envelopes: Envelope[]
  labels: Label[]
  onSaved: () => void
  defaultDate?: string
  editIncome?: Income | null
  editExpense?: Expense | null
  /** Solde cumulé d'une enveloppe (toutes périodes), pour bloquer le découvert. */
  balanceFor?: (envelopeId: string) => number
  /** Solde cumulé du compte "Non réparti" (toutes périodes). */
  unallocatedBalance?: number
}) {
  const editing = type === 'income' ? editIncome : editExpense
  const [amount, setAmount] = useState('')
  const [date, setDate] = useState(defaultDate ?? todayISO())
  const [dueDate, setDueDate] = useState('')
  const [description, setDescription] = useState('')
  const [source, setSource] = useState('')
  const [category, setCategory] = useState('')
  const [envelopeId, setEnvelopeId] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!open) return
    setError('')
    if (editing) {
      setAmount(String(editing.amount))
      setDate(editing.date)
      setDescription(editing.description ?? '')
      if (type === 'income') {
        const inc = editing as Income
        setSource(inc.source)
        setDueDate(inc.due_date ?? '')
      } else {
        const exp = editing as Expense
        setCategory(exp.category)
        setEnvelopeId(exp.envelope_id ?? '')
        setDueDate('')
      }
    } else {
      setAmount('')
      setDate(defaultDate ?? todayISO())
      setDueDate('')
      setDescription('')
      setSource('')
      setCategory('')
      setEnvelopeId('')
    }
  }, [open, editing, type, defaultDate])

  const sourceOptions = useMemo(() => suggestions(labels, SOURCE_KIND, DEFAULT_SOURCES), [labels])
  const categoryOptions = useMemo(() => suggestions(labels, CATEGORY_KIND, DEFAULT_CATEGORIES), [labels])

  const ensureLabel = async (kind: typeof SOURCE_KIND | typeof CATEGORY_KIND, name: string) => {
    const trimmed = name.trim()
    if (!trimmed) return
    const exists = labels.some((l) => l.kind === kind && l.name.toLowerCase() === trimmed.toLowerCase())
    const isDefault = (kind === SOURCE_KIND ? DEFAULT_SOURCES : DEFAULT_CATEGORIES).includes(trimmed)
    if (!exists && !isDefault) {
      try { await addLabel({ kind, name: trimmed }) } catch { /* ignore doublon */ }
    }
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    const value = parseAmountFCFA(amount)
    if (!value) { setError('Entre un montant entier positif (ex. 1 500).'); return }

    // Contrôle comptable strict : une dépense doit sortir d'une source qui a assez d'argent
    if (type === 'expense') {
      if (envelopeId && balanceFor) {
        const own = editExpense && editExpense.envelope_id === envelopeId ? Number(editExpense.amount) : 0
        const bal = balanceFor(envelopeId) + own
        if (value > bal) {
          const name = envelopes.find((x) => x.id === envelopeId)?.name ?? 'cette enveloppe'
          setError(`Pas assez d’argent dans « ${name} » : ${formatFCFA(Math.max(0, bal))} disponible. Transfère d’abord depuis une autre enveloppe.`)
          return
        }
      } else if (!envelopeId && typeof unallocatedBalance === 'number') {
        const own = editExpense && editExpense.envelope_id === null ? Number(editExpense.amount) : 0
        const bal = unallocatedBalance + own
        if (value > bal) {
          setError(`Pas assez d’argent dans « Non réparti » : ${formatFCFA(Math.max(0, bal))} disponible. Choisis une enveloppe ou ajoute un revenu d’abord.`)
          return
        }
      }
    }

    setSaving(true)
    try {
      if (type === 'income') {
        const sourceName = source.trim() || 'Autre'
        await ensureLabel(SOURCE_KIND, sourceName)
        const payload: Omit<Income, 'id' | 'user_id' | 'created_at'> = {
          date,
          amount: value,
          source: sourceName,
          description: description.trim(),
          ...(dueDate ? { due_date: dueDate } : editIncome?.due_date ? { due_date: null } : {}),
        }
        if (editIncome) await updateIncome(editIncome.id, payload)
        else await addIncome(payload)
      } else {
        const categoryName = category.trim() || 'Autre'
        await ensureLabel(CATEGORY_KIND, categoryName)
        const payload = {
          date,
          amount: value,
          envelope_id: envelopeId || null,
          description: description.trim() || categoryName,
          status: 'realisee' as const,
          category: categoryName,
        }
        if (editExpense) await updateExpense(editExpense.id, payload)
        else await addExpense(payload)
      }
      toast.success(editing ? 'Modifications enregistrées' : type === 'income' ? 'Revenu ajouté dans Non réparti' : 'Dépense enregistrée')
      onSaved()
      onClose()
    } catch {
      setError('Impossible d’enregistrer. Vérifie ta connexion et réessaie.')
      toast.error('Enregistrement impossible')
    } finally {
      setSaving(false)
    }
  }

  const title = editing
    ? type === 'income' ? 'Modifier le revenu' : 'Modifier la dépense'
    : type === 'income' ? 'Ajouter un revenu' : 'Ajouter une dépense'

  return (
    <Modal open={open} onClose={onClose} title={title}>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Montant (FCFA)">
          <Input
            inputMode="numeric"
            placeholder="ex. 1 500"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            autoFocus={!editing}
            required
          />
        </Field>

        {type === 'income' ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Date de réception">
              <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
            </Field>
            <Field label="Échéance (optionnel)">
              <Input type="date" value={dueDate} min={date} onChange={(e) => setDueDate(e.target.value)} />
            </Field>
          </div>
        ) : (
          <Field label="Date">
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
          </Field>
        )}

        {type === 'income' ? (
          <Field label="Origine">
            <LabelInput value={source} onChange={setSource} options={sourceOptions} placeholder="ex. Salaire, Argent de poche…" />
          </Field>
        ) : (
          <>
            <Field label="Payé depuis">
              <Select value={envelopeId} onChange={(e) => setEnvelopeId(e.target.value)}>
                <option value="">
                  Non réparti{typeof unallocatedBalance === 'number' ? ` (${formatFCFA(Math.max(0, unallocatedBalance))} dispo)` : ''}
                </option>
                {envelopes.map((env) => (
                  <option key={env.id} value={env.id}>
                    {env.name}{balanceFor ? ` (${formatFCFA(Math.max(0, balanceFor(env.id)))} dispo)` : ''}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Catégorie">
              <LabelInput value={category} onChange={setCategory} options={categoryOptions} placeholder="ex. Repas, Transport…" />
            </Field>
          </>
        )}

        <Field label="Description (optionnel)">
          <Input placeholder={type === 'income' ? 'ex. Salaire de décembre' : 'ex. Repas du midi'} value={description} onChange={(e) => setDescription(e.target.value)} />
        </Field>

        {error && <p role="alert" className="text-[13px] text-clay">{error}</p>}

        <div className="flex gap-3 pt-1">
          <Button type="button" variant="secondary" className="flex-1" onClick={onClose}>Annuler</Button>
          <Button type="submit" className="flex-1" disabled={saving}>
            {saving ? 'Enregistrement…' : editing ? 'Enregistrer' : type === 'income' ? 'Ajouter le revenu' : 'Ajouter la dépense'}
          </Button>
        </div>
      </form>
    </Modal>
  )
}
