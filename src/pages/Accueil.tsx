import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Icon } from '@iconify/react'
import { useUserId, useUserFirstName, useFinanceData } from '../hooks/useFinance'
import { computeBalancesAllTime, computeDaySummary, computeWeekBudget, dailySeries, totalSavings, weeklySeries, savingsSeries, projectProgress } from '../lib/finance'
import { formatFCFA, weekBounds, formatDate, todayISO } from '../lib/format'
import { Card, CardTitle, EmptyState, ProgressBar, Stat } from '../components/ui'
import { TransactionForm } from '../components/TransactionForm'
import {
  Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'

export function Accueil() {
  const userId = useUserId()
  const firstName = useUserFirstName()
  const { data, isLoading, error, refresh } = useFinanceData(userId)
  const [showForm, setShowForm] = useState<'income' | 'expense' | null>(null)
  const [chartMode, setChartMode] = useState<'days' | 'weeks'>('days')
  const today = todayISO()
  const daySummary = useMemo(() => computeDaySummary(data, today), [data, today])
  const budget = useMemo(() => computeWeekBudget(data), [data])
  const savings = useMemo(() => totalSavings(data), [data])
  const daily = useMemo(() => dailySeries(data, 14), [data])
  const weekly = useMemo(() => weeklySeries(data, 6), [data])
  const savingsLine = useMemo(() => savingsSeries(data, 6), [data])
  const projectsRemaining = useMemo(
    () => data.projects.reduce((s, p) => { const g = projectProgress(data, p.id); return s + Math.max(0, g.target - g.saved) }, 0),
    [data],
  )
  const balancesAll = useMemo(() => {
    const m = new Map<string, number>()
    for (const b of computeBalancesAllTime(data)) m.set(b.envelope.id, b.balance)
    return m
  }, [data])
  const { start: ws, end: we } = weekBounds()

  if (error) {
    return <Card><p className="text-clay">Impossible de charger tes données. Réessaie dans un instant.</p></Card>
  }

  const hasData = data.incomes.length + data.expenses.length > 0

  // Checklist de démarrage : disparaît quand tout est fait
  const savingsEnvIds = new Set(data.envelopes.filter((e) => e.type === 'epargne').map((e) => e.id))
  const steps: { label: string; done: boolean; to?: string; onClick?: () => void }[] = [
    { label: 'Ajouter ton premier revenu', done: data.incomes.length > 0, onClick: () => setShowForm('income') },
    { label: 'Répartir ce revenu dans les enveloppes', done: data.allocations.length > 0, to: '/budget' },
    { label: 'Enregistrer une dépense', done: data.expenses.length > 0, onClick: () => setShowForm('expense') },
    { label: 'Créer un projet ou une enveloppe épargne', done: data.projects.length > 0 || data.envelopes.some((e) => e.type === 'epargne'), to: data.projects.length > 0 ? '/budget' : '/projets' },
    { label: 'Alimenter ton épargne', done: data.transfers.some((t) => t.to_envelope_id && savingsEnvIds.has(t.to_envelope_id)), to: '/epargne' },
  ]
  const doneCount = steps.filter((s) => s.done).length

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[13px] text-ink-soft">Semaine du {formatDate(ws)} au {formatDate(we)}</p>
          <h1 className="font-display text-[28px] sm:text-[32px] md:text-[36px] font-semibold tracking-tight mt-1">
            Bonjour{firstName ? ` ${firstName}` : ''}
          </h1>
        </div>
        <div className="flex gap-2 w-full sm:w-auto">
          <button onClick={() => setShowForm('income')} className="pressable flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 rounded-[8px] bg-surface border border-border px-3.5 py-2.5 sm:py-2 text-[13.5px] font-medium hover:border-ink-soft">
            <Icon icon="lucide:plus" width={16} height={16} aria-hidden="true" /> Revenu
          </button>
          <button onClick={() => setShowForm('expense')} className="pressable flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 rounded-[8px] bg-accent text-white px-3.5 py-2.5 sm:py-2 text-[13.5px] font-medium hover:bg-accent-deep">
            <Icon icon="lucide:plus" width={16} height={16} aria-hidden="true" /> Dépense
          </button>
        </div>
      </header>

      {!hasData && !isLoading && (
        <Card>
          <EmptyState
            icon="lucide:wallet"
            title="Ajoute ton premier revenu"
            hint="Reçois ton revenu de la semaine, puis répartis-le dans tes enveloppes."
            action={
              <button onClick={() => setShowForm('income')} className="pressable rounded-[8px] bg-accent text-white px-4 py-2.5 text-[14px] font-medium">
                Ajouter un revenu
              </button>
            }
          />
        </Card>
      )}

      {doneCount < steps.length && !isLoading && (
        <Card>
          <CardTitle>Pour bien démarrer · {doneCount}/{steps.length}</CardTitle>
          <ul className="space-y-1">
            {steps.map((s) => (
              <li key={s.label}>
                {s.done ? (
                  <span className="flex items-center gap-2.5 py-1.5 text-[13.5px] text-ink-faint">
                    <Icon icon="lucide:check-circle-2" width={17} height={17} className="text-income shrink-0" />
                    <span className="line-through">{s.label}</span>
                  </span>
                ) : s.to ? (
                  <Link to={s.to} className="flex items-center gap-2.5 py-1.5 text-[13.5px] text-ink-soft hover:text-accent">
                    <Icon icon="lucide:circle" width={17} height={17} className="text-ink-faint shrink-0" />
                    {s.label}
                    <Icon icon="lucide:chevron-right" width={14} height={14} className="ml-auto text-ink-faint" />
                  </Link>
                ) : (
                  <button onClick={s.onClick} className="pressable flex w-full items-center gap-2.5 py-1.5 text-left text-[13.5px] text-ink-soft hover:text-accent">
                    <Icon icon="lucide:circle" width={17} height={17} className="text-ink-faint shrink-0" />
                    {s.label}
                  </button>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}

      {/* Suivi du jour */}
      <Card>
        <CardTitle
          action={
            <Link to="/operations" className="text-[13px] text-accent font-medium hover:underline">
              Voir la journée
            </Link>
          }
        >
          Aujourd’hui · {formatDate(today)}
        </CardTitle>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
          <Stat label="Dépensé aujourd’hui" value={formatFCFA(daySummary.spentTotal)} tone="expense" sub={`${daySummary.count} opération${daySummary.count > 1 ? 's' : ''}`} />
          <Stat label="Reçu aujourd’hui" value={formatFCFA(daySummary.incomeTotal)} tone="income" sub={daySummary.plannedTotal > 0 ? `${formatFCFA(daySummary.plannedTotal)} prévu` : 'aucune prévue'} />
          <div className="col-span-2 sm:col-span-1 pt-3 sm:pt-0 border-t sm:border-t-0 border-border">
            <Stat
              label="Conseillé / jour"
              value={daySummary.remainingDailyAllowance !== null ? formatFCFA(daySummary.remainingDailyAllowance) : '—'}
              tone="accent"
              sub={`sur ${daySummary.remainingDaysInWeek} jour${daySummary.remainingDaysInWeek > 1 ? 's' : ''} restant${daySummary.remainingDaysInWeek > 1 ? 's' : ''}`}
            />
          </div>
        </div>
      </Card>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 md:gap-4">
        <Card><Stat label="Revenus de la semaine" value={formatFCFA(budget.incomeTotal)} tone="income" /></Card>
        <Card><Stat label="Dépensé" value={formatFCFA(budget.spentTotal)} tone="expense" sub="cette semaine" /></Card>
        <Card><Stat label="Disponible dans les enveloppes" value={formatFCFA(budget.envelopes.reduce((s, e) => s + e.balance, 0))} tone="accent" /></Card>
        <Card><Stat label="Épargne cumulée" value={formatFCFA(savings)} sub="toutes périodes" /></Card>
      </div>

      <div className="grid lg:grid-cols-5 gap-4">
        <Card className="lg:col-span-3">
          <CardTitle
            action={
              <div className="flex items-center gap-2 flex-wrap justify-end">
                <div className="inline-flex rounded-[7px] bg-paper p-0.5 border border-border" role="group" aria-label="Période du graphique">
                  <button
                    type="button"
                    aria-pressed={chartMode === 'days'}
                    onClick={() => setChartMode('days')}
                    className={`pressable rounded-[5px] px-2.5 py-1 text-[11.5px] font-medium ${chartMode === 'days' ? 'bg-surface text-ink shadow-xs' : 'text-ink-soft hover:text-ink'}`}
                  >
                    14 j
                  </button>
                  <button
                    type="button"
                    aria-pressed={chartMode === 'weeks'}
                    onClick={() => setChartMode('weeks')}
                    className={`pressable rounded-[5px] px-2.5 py-1 text-[11.5px] font-medium ${chartMode === 'weeks' ? 'bg-surface text-ink shadow-xs' : 'text-ink-soft hover:text-ink'}`}
                  >
                    6 sem.
                  </button>
                </div>
                <Link to="/rapports" className="text-[12.5px] text-accent font-medium hover:underline">Rapports</Link>
              </div>
            }
          >
            Revenus et dépenses
          </CardTitle>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartMode === 'days' ? daily : weekly} margin={{ top: 4, right: 4, left: -18, bottom: 0 }}>
                <defs>
                  <linearGradient id="gRev" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#1E6B4F" stopOpacity={0.25} />
                    <stop offset="100%" stopColor="#1E6B4F" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="gDep" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#C2492B" stopOpacity={0.22} />
                    <stop offset="100%" stopColor="#C2492B" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#E3DECF" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#656B65' }} axisLine={false} tickLine={false} interval={chartMode === 'days' ? 1 : 0} />
                <YAxis tick={{ fontSize: 11, fill: '#656B65' }} axisLine={false} tickLine={false} tickFormatter={(v) => `${Math.round(v / 1000)}k`} />
                <Tooltip formatter={(v: number) => formatFCFA(v)} contentStyle={{ borderRadius: 10, border: '1px solid #E3DECF', fontSize: 12 }} />
                <Area type="monotone" dataKey="revenus" name="Revenus" stroke="#1E6B4F" strokeWidth={2} fill="url(#gRev)" />
                <Area type="monotone" dataKey="depenses" name="Dépenses" stroke="#C2492B" strokeWidth={2} fill="url(#gDep)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="lg:col-span-2">
          <CardTitle>Enveloppes de la semaine</CardTitle>
          <div className="space-y-4">
            {budget.envelopes.length === 0 && <p className="text-[13px] text-ink-soft">Aucune enveloppe pour l’instant.</p>}
            {budget.envelopes.slice(0, 5).map((eb) => (
              <div key={eb.envelope.id}>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <span className="text-[13.5px] font-medium flex items-center gap-2 min-w-0">
                    <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: eb.envelope.color }} aria-hidden="true" />
                    <span className="truncate">{eb.envelope.name}</span>
                  </span>
                  <span className="text-[12px] sm:text-[12.5px] tnum text-ink-soft shrink-0">
                    {formatFCFA(eb.balance)} <span className="text-ink-faint">/ {formatFCFA(eb.allocated)}</span>
                  </span>
                </div>
                <ProgressBar value={eb.balance} max={eb.allocated || eb.spent} color={eb.envelope.color} label={`Progression ${eb.envelope.name}`} />
              </div>
            ))}
            {budget.unallocated > 0 && (
              <p className="text-[12.5px] text-ochre pt-1">
                {formatFCFA(budget.unallocated)} du revenu n’est pas encore réparti.{' '}
                <Link to="/budget" className="text-accent font-medium">Répartir</Link>
              </p>
            )}
          </div>
        </Card>
      </div>

      <div className="grid lg:grid-cols-2 gap-4">
        <Card>
          <CardTitle>Épargne</CardTitle>
          <div className="h-40">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={savingsLine} margin={{ top: 4, right: 4, left: -18, bottom: 0 }}>
                <defs>
                  <linearGradient id="gSav" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#6B4FA0" stopOpacity={0.25} />
                    <stop offset="100%" stopColor="#6B4FA0" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#E3DECF" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#656B65' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: '#656B65' }} axisLine={false} tickLine={false} tickFormatter={(v) => `${Math.round(v / 1000)}k`} />
                <Tooltip formatter={(v: number) => formatFCFA(v)} contentStyle={{ borderRadius: 10, border: '1px solid #E3DECF', fontSize: 12 }} />
                <Area type="monotone" dataKey="epargne" name="Épargne" stroke="#6B4FA0" strokeWidth={2} fill="url(#gSav)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card>
          <CardTitle action={<Link to="/projets" className="text-[13px] text-accent font-medium">Tous les projets</Link>}>
            Prochains projets
          </CardTitle>
          <div className="space-y-4">
            {data.projects.length === 0 && (
              <p className="text-[13px] text-ink-soft">Aucun projet pour l’instant. <Link to="/projets" className="text-accent">En créer un</Link></p>
            )}
            {data.projects.slice(0, 3).map((p) => {
              const prog = projectProgress(data, p.id)
              return (
                <div key={p.id}>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <span className="text-[13.5px] font-medium flex items-center gap-2 min-w-0">
                      <Icon icon={p.icon || 'lucide:target'} width={16} height={16} style={{ color: p.color }} className="shrink-0" aria-hidden="true" />
                      <span className="truncate">{p.name}</span>
                    </span>
                    <span className="text-[12px] sm:text-[12.5px] tnum text-ink-soft shrink-0">{formatFCFA(prog.saved)} / {formatFCFA(prog.target)}</span>
                  </div>
                  <ProgressBar value={prog.saved} max={prog.target} color={p.color || '#6B4FA0'} label={`Progression ${p.name}`} />
                </div>
              )
            })}
            {data.projects.length > 0 && (
              <p className="text-[12.5px] text-ink-soft border-t border-border pt-3">
                Reste <span className="font-display font-semibold tnum text-ochre">{formatFCFA(projectsRemaining)}</span> à réunir pour tous tes projets.
              </p>
            )}
          </div>
        </Card>
      </div>

      {showForm && (
        <TransactionForm
          type={showForm}
          envelopes={data.envelopes}
          labels={data.labels}
          open
          onClose={() => setShowForm(null)}
          onSaved={refresh}
          balanceFor={(id) => balancesAll.get(id) ?? 0}
        />
      )}
    </div>
  )
}
