import { useMemo, useState } from 'react'
import { useAuth, useFinanceData, useUserId } from '../hooks/useFinance'
import { expensesByCategory, totalSavings } from '../lib/finance'
import { formatDate, formatFCFA, localISODate, todayISO } from '../lib/format'
import { Button, Card, CardTitle } from '../components/ui'
import { downloadCSV, toCSV, type CsvColumn } from '../lib/csv'
import {
  Bar, BarChart, CartesianGrid, Cell, Pie, PieChart,
  ResponsiveContainer, Tooltip, XAxis, YAxis, Legend,
} from 'recharts'

type Granularity = 'day' | 'week' | 'month' | 'year'
type Range = 'week' | 'month' | 'quarter' | 'year' | 'all'
type StatementMode = 'globale' | 'detaillee'

const PIE_COLORS = ['#2545D4', '#1E6B4F', '#B07A1E', '#C2492B', '#6B4FA0', '#0E7490', '#656B65']

function rangeBounds(range: Range): { start: string; end: string; label: string } {
  const now = new Date()
  const end = localISODate(now)
  if (range === 'all') return { start: '0000-01-01', end, label: 'Toutes périodes' }
  if (range === 'week') {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6)
    const start = localISODate(d)
    return { start, end, label: `Du ${formatDate(start)} au ${formatDate(end)}` }
  }
  if (range === 'year') {
    const start = `${now.getFullYear()}-01-01`
    return { start, end, label: `Année ${now.getFullYear()}` }
  }
  const months = range === 'quarter' ? 3 : 1
  const d = new Date(now.getFullYear(), now.getMonth() - months + 1, 1)
  const start = localISODate(d)
  return { start, end, label: `Du ${formatDate(start)} au ${formatDate(end)}` }
}

function formatSigned(diff: number): string {
  if (diff === 0) return formatFCFA(0)
  return `${diff > 0 ? '+' : '−'}${formatFCFA(Math.abs(diff))}`
}

const csvCols: CsvColumn[] = [
  { header: 'Période', value: (r) => String(r.label) },
  { header: 'Revenus', value: (r) => String(r.revenus) },
  { header: 'Dépenses', value: (r) => String(r.depenses) },
  { header: 'Solde', value: (r) => String(Number(r.revenus) - Number(r.depenses)) },
]

export function Rapports() {
  const userId = useUserId()
  const { data: session } = useAuth()
  const { data } = useFinanceData(userId)
  const [granularity, setGranularity] = useState<Granularity>('month')
  const [range, setRange] = useState<Range>('month')
  const [statementMode, setStatementMode] = useState<StatementMode>('globale')

  const { start, end, label: rangeLabel } = useMemo(() => rangeBounds(range), [range])
  const savingsTotal = useMemo(() => totalSavings(data), [data])

  const totals = useMemo(() => {
    const revenus = data.incomes.filter((i) => i.date >= start && i.date <= end).reduce((s, i) => s + Number(i.amount), 0)
    const depenses = data.expenses.filter((e) => e.status === 'realisee' && e.date >= start && e.date <= end).reduce((s, e) => s + Number(e.amount), 0)
    const solde = revenus - depenses
    const tauxEpargne = revenus > 0 ? Math.max(0, Math.round((solde / revenus) * 100)) : 0
    return { revenus, depenses, solde, tauxEpargne }
  }, [data, start, end])

  const catData = useMemo(() => expensesByCategory(data, start, end), [data, start, end])

  const series = useMemo(() => {
    const map = new Map<string, { label: string; revenus: number; depenses: number }>()
    const push = (iso: string, field: 'revenus' | 'depenses', amount: number) => {
      const d = new Date(iso + 'T12:00:00')
      let key: string
      if (granularity === 'day') {
        key = iso
      } else if (granularity === 'year') {
        key = String(d.getFullYear())
      } else if (granularity === 'month') {
        key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
      } else {
        const dd = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()))
        const day = dd.getUTCDay()
        dd.setUTCDate(dd.getUTCDate() + (day === 0 ? -6 : 1 - day))
        key = dd.toISOString().slice(0, 10)
      }
      if (!map.has(key)) map.set(key, { label: key, revenus: 0, depenses: 0 })
      map.get(key)![field] += amount
    }
    for (const i of data.incomes) if (i.date >= start && i.date <= end) push(i.date, 'revenus', Number(i.amount))
    for (const e of data.expenses) if (e.status === 'realisee' && e.date >= start && e.date <= end) push(e.date, 'depenses', Number(e.amount))
    return Array.from(map.values()).sort((a, b) => a.label.localeCompare(b.label))
  }, [data, start, end, granularity])

  const envelopeSummary = useMemo(() => {
    const envMap = new Map<string, { name: string; allocated: number; spent: number }>()
    for (const env of data.envelopes) envMap.set(env.id, { name: env.name, allocated: 0, spent: 0 })
    for (const a of data.allocations) {
      const inc = data.incomes.find((i) => i.id === a.income_id)
      if (!inc || inc.date < start || inc.date > end) continue
      const e = envMap.get(a.envelope_id)
      if (e) e.allocated += Number(a.amount)
    }
    for (const t of data.transfers) {
      if (t.date < start || t.date > end) continue
      const to = envMap.get(t.to_envelope_id)
      if (to) to.allocated += Number(t.amount)
      const from = t.from_envelope_id ? envMap.get(t.from_envelope_id) : null
      if (from) from.allocated -= Number(t.amount)
    }
    for (const e of data.expenses) {
      if (e.status !== 'realisee' || e.date < start || e.date > end || !e.envelope_id) continue
      const env = envMap.get(e.envelope_id)
      if (env) env.spent += Number(e.amount)
    }
    return Array.from(envMap.values()).filter((e) => e.allocated !== 0 || e.spent !== 0)
  }, [data, start, end])

  const envTotals = useMemo(() => {
    const allocated = envelopeSummary.reduce((s, r) => s + r.allocated, 0)
    const spent = envelopeSummary.reduce((s, r) => s + r.spent, 0)
    return { allocated, spent, balance: allocated - spent }
  }, [envelopeSummary])

  const detailLines = useMemo(() => {
    const envName = (id: string | null) =>
      id === null ? 'Non réparti' : data.envelopes.find((e) => e.id === id)?.name ?? 'Enveloppe supprimée'
    const inc = data.incomes
      .filter((i) => i.date >= start && i.date <= end)
      .map((i) => ({ id: `i-${i.id}`, date: i.date, nature: 'Revenu', label: i.description || i.source, account: i.source, debit: 0, credit: Number(i.amount) }))
    const exp = data.expenses
      .filter((e) => e.status === 'realisee' && e.date >= start && e.date <= end)
      .map((e) => ({ id: `e-${e.id}`, date: e.date, nature: 'Dépense', label: e.description || e.category, account: envName(e.envelope_id), debit: Number(e.amount), credit: 0 }))
    return [...inc, ...exp].sort((a, b) => a.date.localeCompare(b.date))
  }, [data, start, end])

  const exportCsv = () => {
    const rows = series.map((s) => ({ label: s.label, revenus: s.revenus, depenses: s.depenses }))
    downloadCSV(`track-finance-rapport-${range}-${granularity}.csv`, toCSV(csvCols, rows))
  }

  const userName = (session?.user as { name?: string } | undefined)?.name ?? ''

  const ranges: { value: Range; label: string }[] = [
    { value: 'week', label: '7 jours' },
    { value: 'month', label: 'Ce mois' },
    { value: 'quarter', label: '3 mois' },
    { value: 'year', label: 'Cette année' },
    { value: 'all', label: 'Tout' },
  ]
  const grans: { value: Granularity; label: string }[] = [
    { value: 'day', label: 'Jour' },
    { value: 'week', label: 'Hebdo' },
    { value: 'month', label: 'Mensuel' },
    { value: 'year', label: 'Annuel' },
  ]

  return (
    <div className="space-y-6">
      {/* En-tête écran */}
      <header className="print:hidden flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-[28px] sm:text-[32px] md:text-[36px] font-semibold tracking-tight">Rapports</h1>
          <p className="text-[13px] text-ink-soft mt-1">{rangeLabel}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <div className="inline-flex rounded-[8px] border border-border bg-surface p-0.5" role="group" aria-label="Format du relevé">
            <button
              type="button"
              aria-pressed={statementMode === 'globale'}
              onClick={() => setStatementMode('globale')}
              className={`pressable rounded-[6px] px-3 py-1.5 text-[13px] font-medium ${statementMode === 'globale' ? 'bg-ink text-paper' : 'text-ink-soft'}`}
            >
              Globale
            </button>
            <button
              type="button"
              aria-pressed={statementMode === 'detaillee'}
              onClick={() => setStatementMode('detaillee')}
              className={`pressable rounded-[6px] px-3 py-1.5 text-[13px] font-medium ${statementMode === 'detaillee' ? 'bg-ink text-paper' : 'text-ink-soft'}`}
            >
              Détaillée
            </button>
          </div>
          <Button variant="secondary" icon="lucide:download" onClick={exportCsv} disabled={series.length === 0}>CSV</Button>
          <Button icon="lucide:printer" onClick={() => window.print()}>Imprimer</Button>
        </div>
      </header>

      {/* Filtres */}
      <div className="print:hidden flex flex-wrap gap-3">
        <div className="flex flex-wrap gap-1" role="group" aria-label="Période">
          {ranges.map((r) => (
            <button key={r.value} onClick={() => setRange(r.value)} aria-pressed={range === r.value}
              className={`pressable rounded-full px-3.5 py-1.5 text-[13px] font-medium border ${range === r.value ? 'bg-ink text-paper border-ink' : 'bg-surface border-border text-ink-soft'}`}>
              {r.label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-1" role="group" aria-label="Regroupement">
          {grans.map((g) => (
            <button key={g.value} onClick={() => setGranularity(g.value)} aria-pressed={granularity === g.value}
              className={`pressable rounded-full px-3.5 py-1.5 text-[13px] font-medium border ${granularity === g.value ? 'bg-accent text-white border-accent' : 'bg-surface border-border text-ink-soft'}`}>
              {g.label}
            </button>
          ))}
        </div>
      </div>

      {/* Relevé financier N&B pour l'impression (masqué à l'écran) */}
      <article className="hidden print:block print-sheet bg-white text-black font-sans text-[12px] leading-snug">
        <div className="flex items-start justify-between border-b-2 border-black pb-3 mb-5">
          <div>
            <p className="text-[18px] font-bold tracking-tight uppercase">Track Finance</p>
            <p className="text-[12px] uppercase tracking-wider text-neutral-700 mt-0.5">
              Relevé financier {statementMode === 'globale' ? 'global' : 'détaillé'}
            </p>
          </div>
          <div className="text-right text-[11px] space-y-0.5">
            {userName && <p className="font-semibold text-[12px]">{userName}</p>}
            <p>Période : <span className="font-medium">{rangeLabel}</span></p>
            <p>Édité le {formatDate(todayISO())}</p>
          </div>
        </div>

        {/* I. Indicateurs clés */}
        <section className="mb-6 print-avoid-break">
          <h2 className="text-[11px] font-bold uppercase tracking-wider border-b border-black pb-1 mb-2.5">
            I. Indicateurs clés de la période
          </h2>
          <table className="w-full border border-black border-collapse">
            <tbody>
              <tr className="border-b border-neutral-400">
                <td className="py-1.5 px-3 border-r border-neutral-400">Total des entrées (revenus)</td>
                <td className="py-1.5 px-3 text-right font-semibold tnum w-44">{formatFCFA(totals.revenus)}</td>
              </tr>
              <tr className="border-b border-neutral-400">
                <td className="py-1.5 px-3 border-r border-neutral-400">Total des sorties (dépenses)</td>
                <td className="py-1.5 px-3 text-right font-semibold tnum">{formatFCFA(totals.depenses)}</td>
              </tr>
              <tr className="border-b border-black bg-neutral-100">
                <td className="py-1.5 px-3 border-r border-neutral-400 font-bold">Solde net de la période</td>
                <td className="py-1.5 px-3 text-right font-bold tnum">{formatSigned(totals.solde)}</td>
              </tr>
              <tr className="border-b border-neutral-400">
                <td className="py-1.5 px-3 border-r border-neutral-400">Taux d’épargne sur la période</td>
                <td className="py-1.5 px-3 text-right font-medium tnum">{totals.tauxEpargne} %</td>
              </tr>
              <tr>
                <td className="py-1.5 px-3 border-r border-neutral-400">Épargne cumulée (toutes périodes)</td>
                <td className="py-1.5 px-3 text-right font-semibold tnum">{formatFCFA(savingsTotal)}</td>
              </tr>
            </tbody>
          </table>
        </section>

        {/* II. Contenu principal : Global ou Détaillé */}
        <section className="mb-6">
          <h2 className="text-[11px] font-bold uppercase tracking-wider border-b border-black pb-1 mb-2.5">
            {statementMode === 'globale' ? 'II. Situation budgétaire par enveloppe' : 'II. Journal des mouvements'}
          </h2>

          {statementMode === 'globale' ? (
            <table className="w-full border border-black border-collapse">
              <thead>
                <tr className="bg-neutral-100 border-b border-black text-left text-[10.5px] uppercase">
                  <th className="py-2 px-3 border-r border-neutral-400">Enveloppe</th>
                  <th className="py-2 px-3 border-r border-neutral-400 text-right w-36">Dotation nette</th>
                  <th className="py-2 px-3 border-r border-neutral-400 text-right w-36">Dépenses</th>
                  <th className="py-2 px-3 text-right w-36">Solde disponible</th>
                </tr>
              </thead>
              <tbody>
                {envelopeSummary.map((row) => (
                  <tr key={row.name} className="border-b border-neutral-300">
                    <td className="py-1.5 px-3 border-r border-neutral-400">{row.name}</td>
                    <td className="py-1.5 px-3 border-r border-neutral-400 text-right tnum">{formatFCFA(row.allocated)}</td>
                    <td className="py-1.5 px-3 border-r border-neutral-400 text-right tnum">{formatFCFA(row.spent)}</td>
                    <td className="py-1.5 px-3 text-right tnum font-medium">{formatSigned(row.allocated - row.spent)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-black bg-neutral-100 font-bold">
                  <td className="py-2 px-3 border-r border-neutral-400">Totaux</td>
                  <td className="py-2 px-3 border-r border-neutral-400 text-right tnum">{formatFCFA(envTotals.allocated)}</td>
                  <td className="py-2 px-3 border-r border-neutral-400 text-right tnum">{formatFCFA(envTotals.spent)}</td>
                  <td className="py-2 px-3 text-right tnum">{formatSigned(envTotals.balance)}</td>
                </tr>
              </tfoot>
            </table>
          ) : (
            <table className="w-full border border-black border-collapse text-[11px]">
              <thead>
                <tr className="bg-neutral-100 border-b border-black text-left text-[10px] uppercase">
                  <th className="py-1.5 px-2.5 border-r border-neutral-400 w-24">Date</th>
                  <th className="py-1.5 px-2.5 border-r border-neutral-400 w-20">Nature</th>
                  <th className="py-1.5 px-2.5 border-r border-neutral-400">Libellé</th>
                  <th className="py-1.5 px-2.5 border-r border-neutral-400">Compte</th>
                  <th className="py-1.5 px-2.5 border-r border-neutral-400 text-right w-28">Débit</th>
                  <th className="py-1.5 px-2.5 text-right w-28">Crédit</th>
                </tr>
              </thead>
              <tbody>
                {detailLines.map((line) => (
                  <tr key={line.id} className="border-b border-neutral-300">
                    <td className="py-1.5 px-2.5 border-r border-neutral-400 whitespace-nowrap tnum">{formatDate(line.date)}</td>
                    <td className="py-1.5 px-2.5 border-r border-neutral-400">{line.nature}</td>
                    <td className="py-1.5 px-2.5 border-r border-neutral-400">{line.label}</td>
                    <td className="py-1.5 px-2.5 border-r border-neutral-400">{line.account}</td>
                    <td className="py-1.5 px-2.5 border-r border-neutral-400 text-right tnum">{line.debit > 0 ? formatFCFA(line.debit) : '—'}</td>
                    <td className="py-1.5 px-2.5 text-right tnum">{line.credit > 0 ? formatFCFA(line.credit) : '—'}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-black bg-neutral-100 font-bold">
                  <td colSpan={4} className="py-2 px-2.5 border-r border-neutral-400">Totaux de la période</td>
                  <td className="py-2 px-2.5 border-r border-neutral-400 text-right tnum">{formatFCFA(totals.depenses)}</td>
                  <td className="py-2 px-2.5 text-right tnum">{formatFCFA(totals.revenus)}</td>
                </tr>
              </tfoot>
            </table>
          )}
        </section>

        <footer className="border-t border-neutral-400 pt-2 mt-8 flex justify-between text-[10px] text-neutral-600">
          <span>Document généré automatiquement par Track Finance.</span>
          <span>Devise : Franc CFA (XOF)</span>
        </footer>
      </article>

      {/* Vue écran */}
      <div className="print:hidden space-y-6">
        {/* Indicateurs clés */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <Card><p className="text-[12px] text-ink-soft">Revenus</p><p className="font-display text-[17px] sm:text-[22px] font-semibold tnum text-income break-words">{formatFCFA(totals.revenus)}</p></Card>
          <Card><p className="text-[12px] text-ink-soft">Dépenses</p><p className="font-display text-[17px] sm:text-[22px] font-semibold tnum text-expense break-words">{formatFCFA(totals.depenses)}</p></Card>
          <Card><p className="text-[12px] text-ink-soft">Solde net</p><p className={`font-display text-[17px] sm:text-[22px] font-semibold tnum break-words ${totals.solde >= 0 ? 'text-income' : 'text-expense'}`}>{formatSigned(totals.solde)}</p></Card>
          <Card><p className="text-[12px] text-ink-soft">Épargne totale</p><p className="font-display text-[17px] sm:text-[22px] font-semibold tnum break-words">{formatFCFA(savingsTotal)}</p><p className="text-[11px] text-ink-faint">Taux : {totals.tauxEpargne} %</p></Card>
        </div>

        {/* Synthèse tabulaire */}
        <Card className="!p-0 overflow-hidden">
          <div className="px-5 py-3.5 border-b border-border flex items-center justify-between bg-paper/60">
            <h2 className="font-display text-[16px] font-semibold">
              {statementMode === 'globale' ? 'Synthèse par enveloppe' : 'Journal des mouvements'}
            </h2>
            <span className="text-[12px] text-ink-faint">{rangeLabel}</span>
          </div>

          {statementMode === 'globale' ? (
            envelopeSummary.length === 0 ? (
              <p className="text-[13px] text-ink-soft p-5">Aucune donnée sur cette période.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-[13.5px] border-collapse">
                  <thead>
                    <tr className="border-b border-border text-left text-[12px] uppercase text-ink-soft">
                      <th className="py-2.5 px-5 font-medium">Enveloppe</th>
                      <th className="py-2.5 px-4 font-medium text-right">Dotation nette</th>
                      <th className="py-2.5 px-4 font-medium text-right">Dépensé</th>
                      <th className="py-2.5 px-5 font-medium text-right">Reste</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {envelopeSummary.map((row) => {
                      const diff = row.allocated - row.spent
                      return (
                        <tr key={row.name}>
                          <td className="py-2.5 px-5 font-medium">{row.name}</td>
                          <td className="py-2.5 px-4 text-right tnum">{formatFCFA(row.allocated)}</td>
                          <td className="py-2.5 px-4 text-right tnum">{formatFCFA(row.spent)}</td>
                          <td className={`py-2.5 px-5 text-right tnum font-semibold ${diff > 0 ? 'text-income' : diff < 0 ? 'text-expense' : 'text-ink-soft'}`}>
                            {formatSigned(diff)}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )
          ) : detailLines.length === 0 ? (
            <p className="text-[13px] text-ink-soft p-5">Aucune opération sur cette période.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-[13px] border-collapse">
                <thead>
                  <tr className="border-b border-border text-left text-[11.5px] uppercase text-ink-soft">
                    <th className="py-2.5 px-4 font-medium">Date</th>
                    <th className="py-2.5 px-3 font-medium">Libellé</th>
                    <th className="py-2.5 px-3 font-medium">Compte</th>
                    <th className="py-2.5 px-3 font-medium text-right">Débit</th>
                    <th className="py-2.5 px-4 font-medium text-right">Crédit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {detailLines.map((line) => (
                    <tr key={line.id}>
                      <td className="py-2 px-4 whitespace-nowrap text-ink-soft tnum">{formatDate(line.date)}</td>
                      <td className="py-2 px-3 font-medium">{line.label}</td>
                      <td className="py-2 px-3 text-ink-soft">{line.account}</td>
                      <td className="py-2 px-3 text-right tnum text-expense">{line.debit > 0 ? formatFCFA(line.debit) : '—'}</td>
                      <td className="py-2 px-4 text-right tnum text-income">{line.credit > 0 ? formatFCFA(line.credit) : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        {/* Graphiques */}
        <div className="grid lg:grid-cols-5 gap-4">
          <Card className="lg:col-span-3">
            <CardTitle>Revenus et dépenses</CardTitle>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={series} margin={{ top: 4, right: 4, left: -14, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E3DECF" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#656B65' }} axisLine={false} tickLine={false} interval="preserveStartEnd" />
                  <YAxis tick={{ fontSize: 10, fill: '#656B65' }} axisLine={false} tickLine={false} tickFormatter={(v) => `${Math.round(v / 1000)}k`} />
                  <Tooltip formatter={(v: number) => formatFCFA(v)} contentStyle={{ borderRadius: 10, border: '1px solid #E3DECF', fontSize: 12 }} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="revenus" name="Revenus" fill="#1E6B4F" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="depenses" name="Dépenses" fill="#C2492B" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>

          <Card className="lg:col-span-2">
            <CardTitle>Où part l’argent</CardTitle>
            {catData.length === 0 ? (
              <p className="text-[13px] text-ink-soft py-8 text-center">Aucune dépense sur la période.</p>
            ) : (
              <>
                <div className="h-48">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie data={catData} dataKey="value" nameKey="name" innerRadius={48} outerRadius={72} paddingAngle={2} strokeWidth={0}>
                        {catData.map((_, i) => <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />)}
                      </Pie>
                      <Tooltip formatter={(v: number) => formatFCFA(v)} contentStyle={{ borderRadius: 10, border: '1px solid #E3DECF', fontSize: 12 }} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <ul className="space-y-1.5 mt-2">
                  {catData.slice(0, 5).map((c, i) => (
                    <li key={c.name} className="flex items-center justify-between text-[13px]">
                      <span className="flex items-center gap-2 text-ink-soft">
                        <span className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: PIE_COLORS[i % PIE_COLORS.length] }} />
                        {c.name}
                      </span>
                      <span className="font-display tnum font-medium">{formatFCFA(c.value)}</span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </Card>
        </div>

        <Card>
          <CardTitle>Alloué vs dépensé par enveloppe</CardTitle>
          {envelopeSummary.length === 0 ? (
            <p className="text-[13px] text-ink-soft">Répartis ton argent dans « Mon argent » pour voir le graphique.</p>
          ) : (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={envelopeSummary} margin={{ top: 4, right: 4, left: -14, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E3DECF" vertical={false} />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#5C625C' }} axisLine={false} tickLine={false} interval={0} angle={-20} textAnchor="end" height={50} />
                  <YAxis tick={{ fontSize: 10, fill: '#656B65' }} axisLine={false} tickLine={false} tickFormatter={(v) => `${Math.round(v / 1000)}k`} />
                  <Tooltip formatter={(v: number) => formatFCFA(v)} contentStyle={{ borderRadius: 10, border: '1px solid #E3DECF', fontSize: 12 }} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="allocated" name="Dotation nette" fill="#2545D4" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="spent" name="Dépensé" fill="#1E6B4F" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>
      </div>
    </div>
  )
}
