import { useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { useUserId, useFinanceData } from '../hooks/useFinance'
import { expensesByCategory, savingsBalanceAt } from '../lib/finance'
import { formatFCFA, localISODate, todayISO } from '../lib/format'
import { Button, Card, CardTitle, ConfirmDialog } from '../components/ui'
import { downloadCSV, downloadJSON, toCSV, type CsvColumn } from '../lib/csv'
import { importAll } from '../lib/repository'
import type { FinanceData } from '../lib/finance'
import {
  Bar, BarChart, CartesianGrid, Cell, Line, LineChart, Pie, PieChart,
  ResponsiveContainer, Tooltip, XAxis, YAxis, Legend,
} from 'recharts'

type Granularity = 'day' | 'week' | 'month' | 'year'
type Range = 'week' | 'month' | 'quarter' | 'year' | 'all'

const PIE_COLORS = ['#2545D4', '#1E6B4F', '#B07A1E', '#C2492B', '#6B4FA0', '#0E7490', '#656B65']

function rangeBounds(range: Range): { start: string; end: string } {
  const now = new Date()
  const end = localISODate(now)
  if (range === 'all') return { start: '0000-01-01', end }
  if (range === 'week') {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6)
    return { start: localISODate(d), end }
  }
  if (range === 'year') return { start: `${now.getFullYear()}-01-01`, end }
  const months = range === 'quarter' ? 3 : 1
  const d = new Date(now.getFullYear(), now.getMonth() - months + 1, 1)
  return { start: localISODate(d), end }
}

const csvCols: CsvColumn[] = [
  { header: 'Période', value: (r) => String(r.label) },
  { header: 'Revenus', value: (r) => String(r.revenus) },
  { header: 'Dépenses', value: (r) => String(r.depenses) },
  { header: 'Solde', value: (r) => String(Number(r.revenus) - Number(r.depenses)) },
]

export function Rapports() {
  const userId = useUserId()
  const { data, refresh } = useFinanceData(userId)
  const [granularity, setGranularity] = useState<Granularity>('month')
  const [range, setRange] = useState<Range>('quarter')
  const [pendingImport, setPendingImport] = useState<Partial<FinanceData> | null>(null)
  const [importBusy, setImportBusy] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  const { start, end } = useMemo(() => rangeBounds(range), [range])

  const totals = useMemo(() => {
    const revenus = data.incomes.filter((i) => i.date >= start && i.date <= end).reduce((s, i) => s + Number(i.amount), 0)
    const depenses = data.expenses.filter((e) => e.status === 'realisee' && e.date >= start && e.date <= end).reduce((s, e) => s + Number(e.amount), 0)
    const prevues = data.expenses.filter((e) => e.status === 'prevue' && e.date >= start && e.date <= end).reduce((s, e) => s + Number(e.amount), 0)
    return { revenus, depenses, prevues, solde: revenus - depenses }
  }, [data, start, end])

  const catData = useMemo(() => expensesByCategory(data, start, end), [data, start, end])

  const series = useMemo(() => {
    const map = new Map<string, { label: string; end: string; revenus: number; depenses: number }>()
    const push = (iso: string, field: 'revenus' | 'depenses', amount: number) => {
      const d = new Date(iso + 'T12:00:00')
      let key: string
      let end: string
      if (granularity === 'day') {
        key = iso
        end = iso
      } else if (granularity === 'year') {
        key = String(d.getFullYear())
        end = `${key}-12-31`
      } else if (granularity === 'month') {
        key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
        end = localISODate(new Date(d.getFullYear(), d.getMonth() + 1, 0))
      } else {
        // semaine : lundi de la semaine ISO
        const dd = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()))
        const day = dd.getUTCDay()
        dd.setUTCDate(dd.getUTCDate() + (day === 0 ? -6 : 1 - day))
        key = dd.toISOString().slice(0, 10)
        dd.setUTCDate(dd.getUTCDate() + 6)
        end = dd.toISOString().slice(0, 10)
      }
      if (!map.has(key)) map.set(key, { label: key, end, revenus: 0, depenses: 0 })
      map.get(key)![field] += amount
    }
    for (const i of data.incomes) if (i.date >= start && i.date <= end) push(i.date, 'revenus', Number(i.amount))
    for (const e of data.expenses) if (e.status === 'realisee' && e.date >= start && e.date <= end) push(e.date, 'depenses', Number(e.amount))
    return Array.from(map.values())
      .sort((a, b) => a.label.localeCompare(b.label))
      .map((p) => ({ label: p.label, revenus: p.revenus, depenses: p.depenses, epargne: savingsBalanceAt(data, p.end) }))
  }, [data, start, end, granularity])

  const budgetVsReal = useMemo(() => {
    // Budget prévu = allocations ; réel = dépenses par enveloppe sur la période
    const envMap = new Map<string, { name: string; prevu: number; reel: number }>()
    for (const env of data.envelopes) envMap.set(env.id, { name: env.name, prevu: 0, reel: 0 })
    for (const a of data.allocations) {
      const inc = data.incomes.find((i) => i.id === a.income_id)
      if (!inc || inc.date < start || inc.date > end) continue
      const e = envMap.get(a.envelope_id)
      if (e) e.prevu += Number(a.amount)
    }
    for (const t of data.transfers) {
      if (t.date < start || t.date > end) continue
      const to = envMap.get(t.to_envelope_id)
      if (to) to.prevu += Number(t.amount)
      const from = t.from_envelope_id ? envMap.get(t.from_envelope_id) : null
      if (from) from.prevu -= Number(t.amount)
    }
    for (const e of data.expenses) {
      if (e.status !== 'realisee' || e.date < start || e.date > end || !e.envelope_id) continue
      const env = envMap.get(e.envelope_id)
      if (env) env.reel += Number(e.amount)
    }
    return Array.from(envMap.values()).filter((e) => e.prevu > 0 || e.reel > 0)
  }, [data, start, end])

  const exportCsv = () => {
    const rows = series.map((s) => ({ label: s.label, revenus: s.revenus, depenses: s.depenses }))
    downloadCSV(`track-finance-rapport-${range}-${granularity}.csv`, toCSV(csvCols, rows))
  }

  const exportJson = () => {
    downloadJSON(`track-finance-export-${todayISO()}.json`, data)
    toast.success('Sauvegarde téléchargée')
  }

  const onPickFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    try {
      const parsed = JSON.parse(await file.text())
      if (typeof parsed !== 'object' || parsed === null) throw new Error('bad')
      setPendingImport(parsed as Partial<FinanceData>)
    } catch {
      toast.error('Fichier illisible : choisis une sauvegarde JSON Track Finance.')
    }
  }

  const doImport = async () => {
    if (!pendingImport) return
    setImportBusy(true)
    try {
      await importAll(pendingImport)
      setPendingImport(null)
      toast.success('Données restaurées')
      refresh()
    } catch {
      toast.error('Restauration impossible : vérifie le fichier et ta connexion.')
    } finally {
      setImportBusy(false)
    }
  }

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
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-[28px] sm:text-[32px] md:text-[36px] font-semibold tracking-tight">Rapports</h1>
          <p className="text-[13px] text-ink-soft mt-1">Tes chiffres, jour par jour, semaine par semaine, mois par mois.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" icon="lucide:download" onClick={exportCsv} disabled={series.length === 0}>CSV</Button>
          <Button variant="secondary" icon="lucide:database-backup" onClick={exportJson}>Sauvegarde</Button>
          <Button variant="secondary" icon="lucide:upload" onClick={() => fileRef.current?.click()}>Restaurer</Button>
          <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={onPickFile} />
        </div>
      </header>

      {/* Filtres */}
      <div className="flex flex-wrap gap-3">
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

      {/* Totaux */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card><p className="text-[12px] sm:text-[12.5px] text-ink-soft">Revenus</p><p className="font-display text-[17px] sm:text-[22px] lg:text-[24px] font-semibold tnum text-income break-words">{formatFCFA(totals.revenus)}</p></Card>
        <Card><p className="text-[12px] sm:text-[12.5px] text-ink-soft">Dépenses réelles</p><p className="font-display text-[17px] sm:text-[22px] lg:text-[24px] font-semibold tnum text-expense break-words">{formatFCFA(totals.depenses)}</p></Card>
        <Card><p className="text-[12px] sm:text-[12.5px] text-ink-soft">Dépenses prévues</p><p className="font-display text-[17px] sm:text-[22px] lg:text-[24px] font-semibold tnum text-ochre break-words">{formatFCFA(totals.prevues)}</p></Card>
        <Card><p className="text-[12px] sm:text-[12.5px] text-ink-soft">Solde</p><p className={`font-display text-[17px] sm:text-[22px] lg:text-[24px] font-semibold tnum break-words ${totals.solde >= 0 ? 'text-income' : 'text-expense'}`}>{formatFCFA(totals.solde)}</p></Card>
      </div>

      <div className="grid lg:grid-cols-5 gap-4">
        {/* Revenus vs dépenses */}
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

        {/* Catégories */}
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

      {/* Budget prévu vs réel */}
      <Card>
        <CardTitle>Budget prévu vs réel</CardTitle>
        {budgetVsReal.length === 0 ? (
          <p className="text-[13px] text-ink-soft">Répartis ton budget dans le Budget pour comparer prévu et réel.</p>
        ) : (
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={budgetVsReal} margin={{ top: 4, right: 4, left: -14, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E3DECF" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#5C625C' }} axisLine={false} tickLine={false} interval={0} angle={-20} textAnchor="end" height={50} />
                <YAxis tick={{ fontSize: 10, fill: '#656B65' }} axisLine={false} tickLine={false} tickFormatter={(v) => `${Math.round(v / 1000)}k`} />
                <Tooltip formatter={(v: number) => formatFCFA(v)} contentStyle={{ borderRadius: 10, border: '1px solid #E3DECF', fontSize: 12 }} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="prevu" name="Prévu" fill="#2545D4" radius={[4, 4, 0, 0]} />
                <Bar dataKey="reel" name="Réel" fill="#1E6B4F" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </Card>

      {/* Évolution mensuelle simple */}
      {granularity !== 'year' && series.length > 0 && (
        <Card>
          <CardTitle>Tendance</CardTitle>
          <p className="text-[12px] text-ink-faint -mt-2 mb-2">L’épargne cumulée apparaît en pointillé violet. Un transfert n’est ni un revenu ni une dépense.</p>
          <div className="h-40">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={series} margin={{ top: 4, right: 4, left: -14, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E3DECF" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#656B65' }} axisLine={false} tickLine={false} interval="preserveStartEnd" />
                <YAxis tick={{ fontSize: 10, fill: '#656B65' }} axisLine={false} tickLine={false} tickFormatter={(v) => `${Math.round(v / 1000)}k`} />
                <Tooltip formatter={(v: number) => formatFCFA(v)} contentStyle={{ borderRadius: 10, border: '1px solid #E3DECF', fontSize: 12 }} />
                <Line type="monotone" dataKey="revenus" name="Revenus" stroke="#1E6B4F" strokeWidth={2} dot={false} />
                <Line type="monotone" dataKey="depenses" name="Dépenses" stroke="#C2492B" strokeWidth={2} dot={false} />
                <Line type="monotone" dataKey="epargne" name="Épargne cumulée" stroke="#6B4FA0" strokeWidth={2} strokeDasharray="5 4" dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Card>
      )}

      <ConfirmDialog
        open={pendingImport !== null}
        onClose={() => setPendingImport(null)}
        onConfirm={doImport}
        busy={importBusy}
        title="Restaurer cette sauvegarde ?"
        message="Les données du fichier seront fusionnées avec tes données actuelles. Les doublons sont évités."
        confirmLabel="Restaurer"
      />
    </div>
  )
}
