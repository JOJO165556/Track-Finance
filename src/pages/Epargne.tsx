import { useMemo, useState } from 'react'
import { Icon } from '@iconify/react'
import { toast } from 'sonner'
import { useUserId, useFinanceData } from '../hooks/useFinance'
import { computeBalancesAllTime, savingsSeries, totalSavings } from '../lib/finance'
import { addTransfer } from '../lib/repository'
import { formatFCFA, parseAmountFCFA, todayISO } from '../lib/format'
import { Button, Card, CardTitle, EmptyState, Field, Input, Modal, ProgressBar, Select } from '../components/ui'
import {
  Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'

export function Epargne() {
  const userId = useUserId()
  const { data, refresh } = useFinanceData(userId)
  const [open, setOpen] = useState(false)
  const [fromEnv, setFromEnv] = useState('')
  const [toEnv, setToEnv] = useState('')
  const [amount, setAmount] = useState('')
  const [date, setDate] = useState(todayISO())
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  const savingsEnvs = useMemo(() => data.envelopes.filter((e) => e.type === 'epargne'), [data])
  const otherEnvs = useMemo(() => data.envelopes.filter((e) => e.type !== 'epargne'), [data])
  const balances = useMemo(() => computeBalancesAllTime(data), [data])
  const balanceMap = useMemo(() => {
    const m = new Map<string, number>()
    for (const b of balances) m.set(b.envelope.id, b.balance)
    return m
  }, [balances])
  const total = useMemo(() => totalSavings(data), [data])
  const series = useMemo(() => savingsSeries(data, 12), [data])

  const openModal = () => {
    setFromEnv('')
    setToEnv((prev) => prev || savingsEnvs[0]?.id || '')
    setDate(todayISO())
    setErr('')
    setOpen(true)
  }

  const feed = async () => {
    const value = parseAmountFCFA(amount)
    if (!toEnv || !value) { setErr('Choisis une enveloppe et un montant entier positif.'); return }
    if (fromEnv) {
      const bal = balanceMap.get(fromEnv) ?? 0
      if (value > bal) {
        setErr(`Solde insuffisant dans cette enveloppe : ${formatFCFA(bal)} disponible.`)
        return
      }
    }
    setBusy(true); setErr('')
    try {
      await addTransfer({
        from_envelope_id: fromEnv || null, to_envelope_id: toEnv, amount: value,
        date, reason: reason || 'Alimentation épargne',
      })
      setAmount(''); setReason(''); setFromEnv(''); setOpen(false)
      toast.success('Épargne alimentée')
      refresh()
    } catch { setErr('Impossible d’enregistrer.'); toast.error('Transfert impossible') } finally { setBusy(false) }
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-[28px] sm:text-[32px] md:text-[36px] font-semibold tracking-tight">Épargne</h1>
          <p className="text-[13px] text-ink-soft mt-1">Mettre de côté, sans que ce soit une dépense.</p>
        </div>
        <Button icon="lucide:plus" onClick={openModal} disabled={savingsEnvs.length === 0}>Alimenter</Button>
      </header>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Card className="sm:col-span-1"><p className="text-[12.5px] text-ink-soft">Total épargné</p><p className="font-display text-[24px] sm:text-[28px] font-semibold tnum text-income break-words mt-1">{formatFCFA(total)}</p></Card>
        <Card className="sm:col-span-2">
          <CardTitle>Évolution sur 12 semaines</CardTitle>
          <div className="h-36">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={series} margin={{ top: 4, right: 4, left: -18, bottom: 0 }}>
                <defs>
                  <linearGradient id="gSav2" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#6B4FA0" stopOpacity={0.3} />
                    <stop offset="100%" stopColor="#6B4FA0" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#E3DECF" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#656B65' }} axisLine={false} tickLine={false} interval="preserveStartEnd" />
                <YAxis tick={{ fontSize: 10, fill: '#656B65' }} axisLine={false} tickLine={false} tickFormatter={(v) => `${Math.round(v / 1000)}k`} />
                <Tooltip formatter={(v: number) => formatFCFA(v)} contentStyle={{ borderRadius: 10, border: '1px solid #E3DECF', fontSize: 12 }} />
                <Area type="monotone" dataKey="epargne" name="Épargne" stroke="#6B4FA0" strokeWidth={2} fill="url(#gSav2)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      {savingsEnvs.length === 0 ? (
        <Card>
          <EmptyState
            icon="lucide:piggy-bank"
            title="Pas encore d’enveloppe épargne"
            hint="Crée une enveloppe de type « épargne » dans le Budget pour commencer à mettre de côté."
          />
        </Card>
      ) : (
        <div className="grid sm:grid-cols-2 gap-3">
          {balances.filter((b) => b.envelope.type === 'epargne').map((b) => (
            <Card key={b.envelope.id} className="!p-4">
              <div className="flex items-center gap-2.5 mb-3">
                <span className="w-9 h-9 rounded-[8px] bg-[#6B4FA0]/10 text-[#6B4FA0] flex items-center justify-center">
                  <Icon icon={b.envelope.icon || 'lucide:piggy-bank'} width={18} height={18} aria-hidden="true" />
                </span>
                <p className="text-[14.5px] font-semibold">{b.envelope.name}</p>
              </div>
              <p className="font-display text-[22px] sm:text-[24px] font-semibold tnum mb-1">{formatFCFA(b.balance)}</p>
              <ProgressBar value={b.balance} max={b.allocated || b.balance} color="#6B4FA0" label={`Solde ${b.envelope.name}`} />
              <p className="text-[12px] text-ink-soft mt-2">Alimentée à hauteur de {formatFCFA(b.allocated)}</p>
            </Card>
          ))}
        </div>
      )}

      <Modal open={open} onClose={() => setOpen(false)} title="Alimenter l’épargne">
        <div className="space-y-4">
          <p className="text-[13px] text-ink-soft">C’est un transfert vers ton enveloppe épargne : ce n’est pas une dépense.</p>
          <Field label="Depuis">
            <Select value={fromEnv} onChange={(e) => setFromEnv(e.target.value)}>
              <option value="">Hors enveloppe (solde libre)</option>
              {otherEnvs.map((env) => (
                <option key={env.id} value={env.id}>
                  {env.name} ({formatFCFA(balanceMap.get(env.id) ?? 0)} dispo)
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Vers l’enveloppe épargne">
            <Select value={toEnv} onChange={(e) => setToEnv(e.target.value)}>
              <option value="">Choisir…</option>
              {savingsEnvs.map((env) => <option key={env.id} value={env.id}>{env.name}</option>)}
            </Select>
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Montant"><Input inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0" autoFocus /></Field>
            <Field label="Date"><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
          </div>
          <Field label="Motif"><Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="ex. fin de journée" /></Field>
          {err && <p role="alert" className="text-[13px] text-clay">{err}</p>}
          <Button className="w-full" onClick={feed} disabled={busy}>Transférer vers l’épargne</Button>
        </div>
      </Modal>
    </div>
  )
}
