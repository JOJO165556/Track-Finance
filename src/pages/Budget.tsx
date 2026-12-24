import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import { useUserId, useFinanceData } from '../hooks/useFinance'
import { computeBalancesAllTime, computeWeekBudget, incomeUnallocated } from '../lib/finance'
import {
  addAllocation, addEnvelope, addTransfer,
  deleteAllocation, deleteEnvelope, deleteTransfer,
  updateAllocation, updateTransfer,
} from '../lib/repository'
import { formatFCFA, parseAmountFCFA, weekBounds, formatDate, todayISO } from '../lib/format'
import { Button, Card, CardTitle, ConfirmDialog, EmptyState, Field, Input, Modal, ProgressBar, Select } from '../components/ui'
import { Icon } from '@iconify/react'
import { TransactionForm } from '../components/TransactionForm'
import type { Allocation, Envelope, EnvelopeType, Transfer } from '../lib/types'

const ENVELOPE_COLORS = ['#2545D4', '#1E6B4F', '#B07A1E', '#C2492B', '#6B4FA0', '#0E7490']
const ENVELOPE_ICONS = ['lucide:shopping-basket', 'lucide:bus', 'lucide:umbrella', 'lucide:piggy-bank', 'lucide:gift', 'lucide:wallet']

type ConfirmTarget =
  | { kind: 'envelope'; id: string; label: string }
  | { kind: 'transfer'; id: string; label: string }
  | { kind: 'allocation'; id: string; label: string }

const AMOUNT_ERR = 'Entre un montant entier positif (ex. 1 500).'

export function Budget() {
  const userId = useUserId()
  const { data, refresh } = useFinanceData(userId)
  const [allocIncomeId, setAllocIncomeId] = useState('')
  const [allocEnvId, setAllocEnvId] = useState('')
  const [allocAmount, setAllocAmount] = useState('')
  const [transferOpen, setTransferOpen] = useState(false)
  const [editingTransfer, setEditingTransfer] = useState<Transfer | null>(null)
  const [envOpen, setEnvOpen] = useState(false)
  const [newEnvName, setNewEnvName] = useState('')
  const [newEnvType, setNewEnvType] = useState<EnvelopeType>('autre')
  const [tFrom, setTFrom] = useState('')
  const [tTo, setTTo] = useState('')
  const [tAmount, setTAmount] = useState('')
  const [tReason, setTReason] = useState('')
  const [tDate, setTDate] = useState(todayISO())
  const [editingAlloc, setEditingAlloc] = useState<Allocation | null>(null)
  const [aEnvId, setAEnvId] = useState('')
  const [aAmount, setAAmount] = useState('')
  const [confirm, setConfirm] = useState<ConfirmTarget | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [form, setForm] = useState<'income' | null>(null)

  const { start: ws, end: we } = weekBounds()
  const budget = useMemo(() => computeWeekBudget(data), [data])
  const weekIncomes = useMemo(() => data.incomes.filter((i) => i.date >= ws && i.date <= we), [data, ws, we])
  const weekAllocations = useMemo(() => {
    const incomeIds = new Set(weekIncomes.map((i) => i.id))
    return data.allocations.filter((a) => incomeIds.has(a.income_id))
  }, [data.allocations, weekIncomes])

  const envName = (id: string | null) => data.envelopes.find((e) => e.id === id)?.name ?? 'Extérieur'

  const balancesAll = useMemo(() => {
    const m = new Map<string, number>()
    for (const b of computeBalancesAllTime(data)) m.set(b.envelope.id, b.balance)
    return m
  }, [data])

  const doAlloc = async () => {
    const amount = parseAmountFCFA(allocAmount)
    if (!allocIncomeId || !allocEnvId || !amount) { setErr(`Choisis un revenu, une enveloppe et un montant. ${AMOUNT_ERR}`); return }
    const remaining = incomeUnallocated(data, allocIncomeId)
    if (amount > remaining) {
      setErr(`Montant supérieur au reste à répartir sur ce revenu (${formatFCFA(Math.max(0, remaining))} disponible).`)
      return
    }
    setBusy(true); setErr('')
    try {
      await addAllocation({ income_id: allocIncomeId, envelope_id: allocEnvId, amount })
      setAllocAmount(''); setAllocEnvId('')
      toast.success('Répartition ajoutée')
      refresh()
    } catch { setErr('Impossible d’enregistrer la répartition.'); toast.error('Répartition impossible') } finally { setBusy(false) }
  }

  const openTransfer = (t?: Transfer) => {
    setEditingTransfer(t ?? null)
    setTFrom(t?.from_envelope_id ?? '')
    setTTo(t?.to_envelope_id ?? '')
    setTAmount(t ? String(t.amount) : '')
    setTReason(t?.reason ?? '')
    setTDate(t?.date ?? todayISO())
    setErr('')
    setTransferOpen(true)
  }

  const doTransfer = async () => {
    const amount = parseAmountFCFA(tAmount)
    if (!tTo || !amount || (tFrom && tFrom === tTo)) { setErr(`Vérifie les enveloppes et le montant. ${AMOUNT_ERR}`); return }
    if (tFrom) {
      const own = editingTransfer && editingTransfer.from_envelope_id === tFrom ? Number(editingTransfer.amount) : 0
      const bal = (balancesAll.get(tFrom) ?? 0) + own
      if (amount > bal) { setErr(`Solde insuffisant : ${envName(tFrom)} n’a que ${formatFCFA(bal)}.`); return }
    }
    setBusy(true); setErr('')
    try {
      const payload = {
        from_envelope_id: tFrom || null, to_envelope_id: tTo, amount,
        date: tDate, reason: tReason,
      }
      if (editingTransfer) await updateTransfer(editingTransfer.id, payload)
      else await addTransfer(payload)
      setTAmount(''); setTReason(''); setTransferOpen(false); setEditingTransfer(null)
      toast.success(editingTransfer ? 'Transfert modifié' : 'Transfert enregistré')
      refresh()
    } catch { setErr('Impossible d’enregistrer le transfert.'); toast.error('Transfert impossible') } finally { setBusy(false) }
  }

  const openEditAlloc = (a: Allocation) => {
    setEditingAlloc(a)
    setAEnvId(a.envelope_id)
    setAAmount(String(a.amount))
  }

  const doEditAlloc = async () => {
    if (!editingAlloc) return
    const amount = parseAmountFCFA(aAmount)
    if (!aEnvId || !amount) { toast.error(`Montant et enveloppe requis. ${AMOUNT_ERR}`); return }
    const remaining = incomeUnallocated(data, editingAlloc.income_id, editingAlloc.id)
    if (amount > remaining) {
      toast.error(`Montant supérieur au reste disponible sur ce revenu (${formatFCFA(Math.max(0, remaining))}).`)
      return
    }
    setBusy(true)
    try {
      await updateAllocation(editingAlloc.id, { envelope_id: aEnvId, amount })
      setEditingAlloc(null)
      toast.success('Répartition modifiée')
      refresh()
    } catch { toast.error('Modification impossible') } finally { setBusy(false) }
  }

  const doNewEnvelope = async () => {
    if (!newEnvName.trim()) return
    setBusy(true)
    try {
      await addEnvelope({
        name: newEnvName.trim(), type: newEnvType,
        color: ENVELOPE_COLORS[data.envelopes.length % ENVELOPE_COLORS.length],
        icon: ENVELOPE_ICONS[data.envelopes.length % ENVELOPE_ICONS.length],
      })
      setNewEnvName(''); setNewEnvType('autre'); setEnvOpen(false)
      toast.success('Enveloppe créée')
      refresh()
    } catch { toast.error('Création impossible') } finally { setBusy(false) }
  }

  const doConfirmDelete = async () => {
    if (!confirm) return
    setBusy(true)
    try {
      if (confirm.kind === 'envelope') await deleteEnvelope(confirm.id)
      else if (confirm.kind === 'transfer') await deleteTransfer(confirm.id)
      else await deleteAllocation(confirm.id)
      toast.success('Supprimé')
      setConfirm(null)
      refresh()
    } catch { toast.error('Suppression impossible') } finally { setBusy(false) }
  }

  const confirmMessages: Record<ConfirmTarget['kind'], string> = {
    envelope: 'L’enveloppe et ses répartitions seront supprimées. Les dépenses déjà enregistrées sont conservées.',
    transfer: 'Ce transfert sera retiré des soldes des enveloppes.',
    allocation: 'Cette répartition sera retirée. Le revenu reste enregistré.',
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-[28px] sm:text-[32px] md:text-[36px] font-semibold tracking-tight">Budget</h1>
          <p className="text-[13px] text-ink-soft mt-1">Semaine du {formatDate(ws)} au {formatDate(we)}</p>
        </div>
        <div className="flex gap-2 flex-wrap">
          <Button variant="secondary" icon="lucide:plus" onClick={() => setEnvOpen(true)}>Enveloppe</Button>
          <Button icon="lucide:repeat" onClick={() => openTransfer()}>Transférer</Button>
        </div>
      </header>

      {/* Synthèse */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        <Card><p className="text-[12px] sm:text-[12.5px] text-ink-soft">Revenus</p><p className="font-display text-[17px] sm:text-[22px] font-semibold tnum text-income break-words">{formatFCFA(budget.incomeTotal)}</p></Card>
        <Card><p className="text-[12px] sm:text-[12.5px] text-ink-soft">Réparti</p><p className="font-display text-[17px] sm:text-[22px] font-semibold tnum break-words">{formatFCFA(budget.allocatedTotal)}</p></Card>
        <Card className="col-span-2 sm:col-span-1"><p className="text-[12px] sm:text-[12.5px] text-ink-soft">Non réparti</p><p className={`font-display text-[17px] sm:text-[22px] font-semibold tnum break-words ${budget.unallocated > 0 ? 'text-ochre' : budget.unallocated < 0 ? 'text-clay' : ''}`}>{formatFCFA(budget.unallocated)}</p></Card>
      </div>

      {/* Répartition */}
      <Card>
        <CardTitle action={<button onClick={() => setForm('income')} className="pressable text-[13px] text-accent font-medium">+ Revenu</button>}>Répartir un revenu</CardTitle>
        {weekIncomes.length === 0 ? (
          <p className="text-[13px] text-ink-soft">
            Aucun revenu cette semaine.{' '}
            <button className="text-accent font-medium" onClick={() => setForm('income')}>Ajouter un revenu</button>
          </p>
        ) : (
          <div className="grid sm:grid-cols-[1fr_1fr_140px_auto] gap-3 items-end">
            <Field label="Revenu" hint="Tes revenus de cette semaine. Ajoutes-en un depuis Opérations si besoin.">
              <Select value={allocIncomeId} onChange={(e) => setAllocIncomeId(e.target.value)}>
                <option value="">Choisir…</option>
                {weekIncomes.map((i) => {
                  const rest = incomeUnallocated(data, i.id)
                  return (
                    <option key={i.id} value={i.id}>
                      {i.description || i.source || 'Revenu'} · {formatFCFA(Number(i.amount))} (reste {formatFCFA(Math.max(0, rest))})
                    </option>
                  )
                })}
              </Select>
            </Field>
            <Field label="Enveloppe">
              <Select value={allocEnvId} onChange={(e) => setAllocEnvId(e.target.value)}>
                <option value="">Choisir…</option>
                {data.envelopes.map((env) => <option key={env.id} value={env.id}>{env.name}</option>)}
              </Select>
            </Field>
            <Field label="Montant">
              <Input inputMode="numeric" placeholder="0" value={allocAmount} onChange={(e) => setAllocAmount(e.target.value)} />
            </Field>
            <Button onClick={doAlloc} disabled={busy}>Ajouter</Button>
          </div>
        )}
        {err && <p role="alert" className="text-[13px] text-clay mt-3">{err}</p>}

        {weekAllocations.length > 0 && (
          <div className="mt-5 border-t border-border pt-4">
            <p className="text-[12px] font-medium text-ink-faint mb-2">RÉPARTITIONS DE LA SEMAINE</p>
            <ul className="space-y-1.5">
              {weekAllocations.map((a) => {
                const inc = data.incomes.find((i) => i.id === a.income_id)
                const env = data.envelopes.find((e) => e.id === a.envelope_id)
                return (
                  <li key={a.id} className="flex items-center justify-between text-[13.5px]">
                    <span className="text-ink-soft truncate">
                      {inc?.description || inc?.source || 'Revenu'} → {env?.name ?? 'enveloppe supprimée'}
                    </span>
                    <span className="flex items-center gap-1 shrink-0">
                      <span className="font-display tnum font-medium mr-1">{formatFCFA(Number(a.amount))}</span>
                      <button onClick={() => openEditAlloc(a)} className="pressable w-7 h-7 rounded-full flex items-center justify-center text-ink-faint hover:text-accent" aria-label="Modifier la répartition">
                        <Icon icon="lucide:pencil" width={13} height={13} />
                      </button>
                      <button onClick={() => setConfirm({ kind: 'allocation', id: a.id, label: `${env?.name ?? 'Répartition'}` })} className="pressable w-7 h-7 rounded-full flex items-center justify-center text-ink-faint hover:text-clay" aria-label="Retirer la répartition">
                        <Icon icon="lucide:x" width={13} height={13} />
                      </button>
                    </span>
                  </li>
                )
              })}
            </ul>
          </div>
        )}
      </Card>

      {/* Enveloppes */}
      <div>
        <h2 className="font-display text-[19px] font-semibold mb-3">Enveloppes</h2>
        {budget.envelopes.length === 0 ? (
          <Card><EmptyState icon="lucide:wallet" title="Pas encore d’enveloppe" hint="Ajoute une enveloppe pour répartir ton budget." action={<Button onClick={() => setEnvOpen(true)}>Créer une enveloppe</Button>} /></Card>
        ) : (
          <div className="grid sm:grid-cols-2 gap-3">
            {budget.envelopes.map((eb) => (
              <Card key={eb.envelope.id} className="!p-4">
                <div className="flex items-start justify-between mb-3">
                  <div className="flex items-center gap-2.5">
                    <span className="w-9 h-9 rounded-[8px] flex items-center justify-center" style={{ backgroundColor: eb.envelope.color + '1A', color: eb.envelope.color }}>
                      <Icon icon={eb.envelope.icon || 'lucide:wallet'} width={18} height={18} />
                    </span>
                    <div>
                      <p className="text-[14.5px] font-semibold">{eb.envelope.name}</p>
                      <p className="text-[11.5px] text-ink-faint capitalize">{eb.envelope.type}</p>
                    </div>
                  </div>
                  <button onClick={() => setConfirm({ kind: 'envelope', id: eb.envelope.id, label: eb.envelope.name })} aria-label={`Supprimer l’enveloppe ${eb.envelope.name}`} className="pressable w-8 h-8 rounded-full flex items-center justify-center text-ink-faint hover:text-clay">
                    <Icon icon="lucide:trash-2" width={14} height={14} aria-hidden="true" />
                  </button>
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
      </div>

      {/* Transferts récents */}
      {data.transfers.length > 0 && (
        <Card>
          <CardTitle>Transferts récents</CardTitle>
          <ul className="space-y-2.5">
            {data.transfers.slice(0, 6).map((t) => (
              <li key={t.id} className="flex items-center justify-between text-[13.5px]">
                <span className="text-ink-soft truncate">{envName(t.from_envelope_id)} → {envName(t.to_envelope_id)}{t.reason ? ` · ${t.reason}` : ''}</span>
                <span className="flex items-center gap-1 shrink-0">
                  <span className="font-display tnum font-semibold mr-1">{formatFCFA(Number(t.amount))}</span>
                  <button onClick={() => openTransfer(t)} className="pressable w-7 h-7 rounded-full flex items-center justify-center text-ink-faint hover:text-accent" aria-label="Modifier le transfert">
                    <Icon icon="lucide:pencil" width={13} height={13} />
                  </button>
                  <button onClick={() => setConfirm({ kind: 'transfer', id: t.id, label: `${envName(t.from_envelope_id)} → ${envName(t.to_envelope_id)}` })} className="pressable w-7 h-7 rounded-full flex items-center justify-center text-ink-faint hover:text-clay" aria-label="Supprimer">
                    <Icon icon="lucide:trash-2" width={13} height={13} />
                  </button>
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {/* Modals */}
      <Modal open={transferOpen} onClose={() => { setTransferOpen(false); setEditingTransfer(null) }} title={editingTransfer ? 'Modifier le transfert' : 'Transférer de l’argent'}>
        <div className="space-y-4">
          <p className="text-[13px] text-ink-soft">Un transfert déplace du budget entre enveloppes. Ce n’est pas une dépense.</p>
          <Field label="Depuis">
            <Select value={tFrom} onChange={(e) => setTFrom(e.target.value)}>
              <option value="">Hors enveloppe (ex. solde libre)</option>
              {data.envelopes.map((env) => <option key={env.id} value={env.id}>{env.name} ({formatFCFA(balancesAll.get(env.id) ?? 0)} dispo)</option>)}
            </Select>
          </Field>
          <Field label="Vers">
            <Select value={tTo} onChange={(e) => setTTo(e.target.value)}>
              <option value="">Choisir…</option>
              {data.envelopes.filter((e) => e.id !== tFrom).map((env) => <option key={env.id} value={env.id}>{env.name}</option>)}
            </Select>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Montant"><Input inputMode="numeric" value={tAmount} onChange={(e) => setTAmount(e.target.value)} placeholder="0" /></Field>
            <Field label="Date"><Input type="date" value={tDate} onChange={(e) => setTDate(e.target.value)} /></Field>
          </div>
          <Field label="Motif"><Input value={tReason} onChange={(e) => setTReason(e.target.value)} placeholder="ex. épargne projet" /></Field>
          {err && <p role="alert" className="text-[13px] text-clay">{err}</p>}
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

      {form && (
        <TransactionForm type="income" envelopes={data.envelopes} labels={data.labels} open onClose={() => setForm(null)} onSaved={refresh} />
      )}

      <ConfirmDialog
        open={confirm !== null}
        onClose={() => setConfirm(null)}
        onConfirm={doConfirmDelete}
        busy={busy}
        title={confirm?.kind === 'envelope' ? 'Supprimer cette enveloppe ?' : confirm?.kind === 'transfer' ? 'Supprimer ce transfert ?' : 'Retirer cette répartition ?'}
        message={confirm ? `${confirm.label}. ${confirmMessages[confirm.kind]}` : ''}
        confirmLabel={confirm?.kind === 'allocation' ? 'Retirer' : 'Supprimer'}
      />
    </div>
  )
}
