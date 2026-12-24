import { useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { Button, Field, Input, Modal, Select } from './ui'
import { addExpense, addIncome, addLabel, updateExpense, updateIncome } from '../lib/repository'
import { formatFCFA, parseAmountFCFA, todayISO } from '../lib/format'
import type { Envelope, Expense, ExpenseStatus, Income, Label } from '../lib/types'

export const DEFAULT_SOURCES = ['Salaire', 'Don reçu', 'Cadeau', 'Remboursement', 'Prime / bonus', 'Autre']
export const DEFAULT_CATEGORIES = ['Repas', 'Transport', 'Courses', 'Loisirs', 'Santé', 'Abonnement', 'Autre']

const SOURCE_KIND = 'income_source' as const
const CATEGORY_KIND = 'expense_category' as const

/** Suggestions = libellés perso + valeurs par défaut, dédupliquées. */
function suggestions(labels: Label[], kind: typeof SOURCE_KIND | typeof CATEGORY_KIND, defaults: string[]): string[] {
  const custom = labels.filter((l) => l.kind === kind).map((l) => l.name)
  return Array.from(new Set([...defaults, ...custom]))
}

/** Champ libellé : saisie libre + suggestions en puces cliquables (datalist absent sur iOS). */
function LabelInput({ value, onChange, options, placeholder }: {
  value: string; onChange: (v: string) => void; options: string[]; placeholder?: string
}) {
  const suggestions = options
    .filter((o) => o.toLowerCase() !== value.trim().toLowerCase())
    .slice(0, 8)
  return (
    <div>
      <Input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        autoComplete="off"
      />
      {suggestions.length > 0 && (
        <div className="flex flex-wrap gap-1.5 mt-2">
          {suggestions.map((o) => (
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
}) {
  const editing = type === 'income' ? editIncome : editExpense
  const [amount, setAmount] = useState('')
  const [date, setDate] = useState(defaultDate ?? todayISO())
  const [description, setDescription] = useState('')
  const [source, setSource] = useState('')
  const [category, setCategory] = useState('')
  const [envelopeId, setEnvelopeId] = useState('')
  const [status, setStatus] = useState<ExpenseStatus>('realisee')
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
        setSource((editing as Income).source)
      } else {
        const exp = editing as Expense
        setCategory(exp.category)
        setEnvelopeId(exp.envelope_id ?? '')
        setStatus(exp.status)
      }
    } else {
      setAmount('')
      setDate(defaultDate ?? todayISO())
      setDescription('')
      setSource('')
      setCategory('')
      setEnvelopeId('')
      setStatus('realisee')
    }
  }, [open, editing, type, defaultDate])

  const sourceOptions = useMemo(() => suggestions(labels, SOURCE_KIND, DEFAULT_SOURCES), [labels])
  const categoryOptions = useMemo(() => suggestions(labels, CATEGORY_KIND, DEFAULT_CATEGORIES), [labels])

  const reset = () => {
    setAmount(''); setDate(defaultDate ?? todayISO()); setDescription('')
    setSource(''); setCategory(''); setEnvelopeId(''); setStatus('realisee'); setError('')
  }

  const ensureLabel = async (kind: typeof SOURCE_KIND | typeof CATEGORY_KIND, name: string) => {
    const trimmed = name.trim()
    if (!trimmed) return
    const exists = labels.some((l) => l.kind === kind && l.name.toLowerCase() === trimmed.toLowerCase())
    const isDefault = (kind === SOURCE_KIND ? DEFAULT_SOURCES : DEFAULT_CATEGORIES).includes(trimmed)
    if (!exists && !isDefault) {
      try { await addLabel({ kind, name: trimmed }) } catch { /* doublon ou hors-ligne : on continue */ }
    }
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    const value = parseAmountFCFA(amount)
    if (!value) { setError('Entre un montant entier positif (ex. 1 500).'); return }
    if (type === 'expense' && envelopeId && status === 'realisee' && balanceFor) {
      // En édition sur la même enveloppe, on rend son propre montant disponible.
      const own = editExpense && editExpense.envelope_id === envelopeId ? Number(editExpense.amount) : 0
      const bal = balanceFor(envelopeId) + own
      if (value > bal) {
        setError(`Solde insuffisant dans cette enveloppe : ${formatFCFA(bal)} disponible.`)
        toast.error('Solde insuffisant')
        return
      }
    }
    setSaving(true)
    try {
      if (type === 'income') {
        const sourceName = source.trim() || 'Autre'
        await ensureLabel(SOURCE_KIND, sourceName)
        const payload = { date, amount: value, source: sourceName, description: description.trim() }
        if (editIncome) await updateIncome(editIncome.id, payload)
        else await addIncome(payload)
      } else {
        const categoryName = category.trim() || 'Autre'
        await ensureLabel(CATEGORY_KIND, categoryName)
        const payload = {
          date, amount: value,
          envelope_id: envelopeId || null,
          description: description.trim() || categoryName,
          status,
          category: categoryName,
        }
        if (editExpense) await updateExpense(editExpense.id, payload)
        else await addExpense(payload)
      }
      reset()
      toast.success(editing ? 'Modifications enregistrées' : type === 'income' ? 'Revenu enregistré' : 'Dépense enregistrée')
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
    : type === 'income' ? 'Nouveau revenu' : 'Nouvelle dépense'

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
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field label="Date">
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
          </Field>
          {type === 'income' ? (
            <Field label="Origine" hint="Choisis une suggestion ou écris la tienne : elle est enregistrée pour la prochaine fois.">
              <LabelInput value={source} onChange={setSource} options={sourceOptions} placeholder="ex. Salaire, Don…" />
            </Field>
          ) : (
            <Field label="Catégorie" hint="Écris la tienne ou choisis une suggestion.">
              <LabelInput value={category} onChange={setCategory} options={categoryOptions} placeholder="ex. Repas, Transport…" />
            </Field>
          )}
        </div>
        {type === 'expense' && (
          <>
            <Field label="Enveloppe" hint="L’argent est déduit de cette enveloppe.">
              <Select value={envelopeId} onChange={(e) => setEnvelopeId(e.target.value)}>
                <option value="">Sans enveloppe</option>
                {envelopes.map((env) => (
                  <option key={env.id} value={env.id}>
                    {env.name}{balanceFor ? ` (${formatFCFA(balanceFor(env.id))} dispo)` : ''}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Statut">
              <Select value={status} onChange={(e) => setStatus(e.target.value as ExpenseStatus)}>
                <option value="realisee">Dépense réelle</option>
                <option value="prevue">Dépense prévue</option>
              </Select>
            </Field>
          </>
        )}
        <Field label="Description">
          <Input placeholder={type === 'income' ? 'ex. Salaire de décembre' : 'ex. Repas du midi'} value={description} onChange={(e) => setDescription(e.target.value)} />
        </Field>
        {error && <p role="alert" className="text-[13px] text-clay">{error}</p>}
        <div className="flex gap-3 pt-1">
          <Button type="button" variant="secondary" className="flex-1" onClick={onClose}>Annuler</Button>
          <Button type="submit" className="flex-1" disabled={saving}>
            {saving ? 'Enregistrement…' : editing ? 'Enregistrer les changements' : type === 'income' ? 'Enregistrer le revenu' : 'Enregistrer la dépense'}
          </Button>
        </div>
      </form>
    </Modal>
  )
}
