import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { Icon } from '@iconify/react'
import { useUserId, useFinanceData } from '../hooks/useFinance'
import { computeBalancesAllTime, savingsSeries, totalSavings } from '../lib/finance'
import { formatDate, formatFCFA } from '../lib/format'
import { Card, CardTitle, EmptyState, ProgressBar } from '../components/ui'
import {
  Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'

export function Epargne() {
  const userId = useUserId()
  const { data } = useFinanceData(userId)

  const savingsEnvs = useMemo(() => data.envelopes.filter((e) => e.type === 'epargne'), [data.envelopes])
  const savingsIds = useMemo(() => new Set(savingsEnvs.map((e) => e.id)), [savingsEnvs])
  const balances = useMemo(() => computeBalancesAllTime(data), [data])
  const total = useMemo(() => totalSavings(data), [data])
  const series = useMemo(() => savingsSeries(data, 12), [data])

  const movements = useMemo(() => {
    const out: { id: string; date: string; label: string; detail: string; amount: number }[] = []
    for (const a of data.allocations) {
      if (!savingsIds.has(a.envelope_id)) continue
      const inc = data.incomes.find((i) => i.id === a.income_id)
      const env = data.envelopes.find((e) => e.id === a.envelope_id)
      out.push({
        id: `al-${a.id}`,
        date: inc?.date ?? a.created_at.slice(0, 10),
        label: inc?.description || inc?.source || 'Revenu',
        detail: `Répartition → ${env?.name ?? 'Épargne'}`,
        amount: Number(a.amount),
      })
    }
    for (const t of data.transfers) {
      if (!savingsIds.has(t.to_envelope_id) && !(t.from_envelope_id && savingsIds.has(t.from_envelope_id))) continue
      const toEnv = data.envelopes.find((e) => e.id === t.to_envelope_id)?.name ?? 'Épargne'
      const fromEnv = t.from_envelope_id ? data.envelopes.find((e) => e.id === t.from_envelope_id)?.name ?? 'Enveloppe' : 'Non réparti'
      const incoming = savingsIds.has(t.to_envelope_id)
      out.push({
        id: `tr-${t.id}`,
        date: t.date,
        label: t.reason || 'Transfert',
        detail: `${fromEnv} → ${toEnv}`,
        amount: incoming ? Number(t.amount) : -Number(t.amount),
      })
    }
    return out.sort((a, b) => b.date.localeCompare(a.date)).slice(0, 15)
  }, [data, savingsIds])

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-[28px] sm:text-[32px] md:text-[36px] font-semibold tracking-tight">Épargne</h1>
          <p className="text-[13px] text-ink-soft mt-1">L’argent mis de côté depuis tes revenus ou tes transferts.</p>
        </div>
        <Link
          to="/gestion"
          className="pressable inline-flex items-center gap-2 rounded-[8px] bg-accent text-white px-4 py-2.5 text-[14px] font-medium hover:bg-accent-deep"
        >
          <Icon icon="lucide:arrow-right" width={16} height={16} aria-hidden="true" />
          Gérer dans Mon argent
        </Link>
      </header>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Card className="sm:col-span-1">
          <p className="text-[12.5px] text-ink-soft">Total épargné</p>
          <p className="font-display text-[24px] sm:text-[28px] font-semibold tnum text-income break-words mt-1">{formatFCFA(total)}</p>
          <p className="text-[12px] text-ink-faint mt-1">toutes périodes</p>
        </Card>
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
            hint="Crée une enveloppe de type « Épargne » dans Mon argent pour mettre de côté."
            action={
              <Link to="/gestion?onglet=enveloppes" className="pressable inline-flex items-center rounded-[8px] bg-accent text-white px-4 py-2.5 text-[14px] font-medium">
                Ouvrir les enveloppes
              </Link>
            }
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
              <p className="text-[12px] text-ink-soft mt-2">
                {formatFCFA(b.allocated)} reçus au total
                {b.spent > 0 ? ` · ${formatFCFA(b.spent)} retirés` : ''}
              </p>
            </Card>
          ))}
        </div>
      )}

      {movements.length > 0 && (
        <Card>
          <CardTitle>Mouvements récents</CardTitle>
          <ul className="divide-y divide-border">
            {movements.map((m) => (
              <li key={m.id} className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0 text-[13.5px]">
                <div className="min-w-0">
                  <p className="font-medium truncate">{m.label}</p>
                  <p className="text-[12px] text-ink-faint truncate">{formatDate(m.date)} · {m.detail}</p>
                </div>
                <span className={`font-display tnum font-semibold shrink-0 ${m.amount >= 0 ? 'text-income' : 'text-expense'}`}>
                  {m.amount >= 0 ? '+' : '−'}{formatFCFA(Math.abs(m.amount))}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  )
}
