import { useMemo, useState } from 'react'
import { Icon } from '@iconify/react'
import { toast } from 'sonner'
import { useUserId, useFinanceData } from '../hooks/useFinance'
import { addContribution, addProject, deleteContribution, deleteProject, updateProject } from '../lib/repository'
import { computeBalancesAllTime, projectProgress, totalUnallocated } from '../lib/finance'
import { formatFCFA, formatDate, parseAmountFCFA, todayISO } from '../lib/format'
import { Button, Card, ConfirmDialog, EmptyState, Field, Input, Modal, ProgressBar, Select } from '../components/ui'
import type { Project } from '../lib/types'

const PROJECT_COLORS = ['#6B4FA0', '#2545D4', '#1E6B4F', '#B07A1E', '#C2492B', '#0E7490']
const PROJECT_ICONS = ['lucide:smartphone', 'lucide:shirt', 'lucide:bike', 'lucide:laptop', 'lucide:gift', 'lucide:home']

export function Projets() {
  const userId = useUserId()
  const { data, refresh } = useFinanceData(userId)
  const [createOpen, setCreateOpen] = useState(false)
  const [editing, setEditing] = useState<Project | null>(null)
  const [feedOpen, setFeedOpen] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [target, setTarget] = useState('')
  const [deadline, setDeadline] = useState('')
  const [icon, setIcon] = useState(PROJECT_ICONS[0])
  const [color, setColor] = useState(PROJECT_COLORS[0])
  const [amount, setAmount] = useState('')
  const [fromEnv, setFromEnv] = useState('')
  const [feedDate, setFeedDate] = useState(todayISO())
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [confirmProject, setConfirmProject] = useState<Project | null>(null)

  const unallocated = useMemo(() => totalUnallocated(data), [data])
  const balancesAll = useMemo(() => {
    const m = new Map<string, number>()
    for (const b of computeBalancesAllTime(data)) m.set(b.envelope.id, b.balance)
    return m
  }, [data])

  const totals = useMemo(() => {
    let target = 0, saved = 0
    for (const p of data.projects) {
      const prog = projectProgress(data, p.id)
      target += prog.target
      saved += prog.saved
    }
    return { target, saved, remaining: Math.max(0, target - saved) }
  }, [data])

  const openEdit = (p: Project) => {
    setEditing(p)
    setName(p.name)
    setTarget(String(p.target_amount))
    setDeadline(p.deadline ?? '')
    setIcon(p.icon || PROJECT_ICONS[0])
    setColor(p.color || PROJECT_COLORS[0])
    setErr('')
    setCreateOpen(true)
  }

  const openCreate = () => {
    setEditing(null)
    setName(''); setTarget(''); setDeadline(''); setIcon(PROJECT_ICONS[0]); setColor(PROJECT_COLORS[0]); setErr('')
    setCreateOpen(true)
  }

  const create = async () => {
    const value = parseAmountFCFA(target)
    if (!name.trim() || !value) { setErr('Donne un nom et un montant cible entier positif.'); return }
    setBusy(true); setErr('')
    try {
      if (editing) {
        await updateProject(editing.id, {
          name: name.trim(), target_amount: value,
          deadline: deadline || null, icon, color,
        })
      } else {
        await addProject({
          name: name.trim(), target_amount: value,
          deadline: deadline || null, icon, color,
        })
      }
      setName(''); setTarget(''); setDeadline(''); setCreateOpen(false); setEditing(null)
      toast.success(editing ? 'Projet modifié' : 'Projet créé')
      refresh()
    } catch { setErr('Impossible d’enregistrer le projet.'); toast.error('Enregistrement impossible') } finally { setBusy(false) }
  }

  const feed = async () => {
    if (!feedOpen) return
    const value = parseAmountFCFA(amount)
    if (!value) { setErr('Entre un montant entier positif (ex. 5 000).'); return }
    const avail = fromEnv ? (balancesAll.get(fromEnv) ?? 0) : unallocated
    if (value > avail) {
      const label = fromEnv ? (data.envelopes.find((e) => e.id === fromEnv)?.name ?? 'cette enveloppe') : 'Non réparti'
      setErr(`Pas assez d’argent dans « ${label} » : ${formatFCFA(Math.max(0, avail))} disponible.`)
      return
    }
    setBusy(true); setErr('')
    try {
      await addContribution({
        project_id: feedOpen,
        from_envelope_id: fromEnv || null,
        amount: value,
        date: feedDate,
        note: note.trim(),
      })
      setAmount(''); setNote(''); setFromEnv(''); setFeedDate(todayISO()); setFeedOpen(null)
      toast.success('Contribution ajoutée')
      refresh()
    } catch (err) {
      setErr(err instanceof Error && err.message ? err.message : 'Impossible d’ajouter la contribution.')
      toast.error('Ajout impossible')
    } finally { setBusy(false) }
  }

  const removeProject = async () => {
    if (!confirmProject) return
    setBusy(true)
    try {
      await deleteProject(confirmProject.id)
      setConfirmProject(null)
      toast.success('Projet supprimé')
      refresh()
    } catch { toast.error('Suppression impossible') } finally { setBusy(false) }
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-[28px] sm:text-[32px] md:text-[36px] font-semibold tracking-tight">Projets</h1>
          <p className="text-[13px] text-ink-soft mt-1">Les achats à venir, financés petit à petit.</p>
        </div>
        <Button icon="lucide:plus" onClick={openCreate}>Nouveau projet</Button>
      </header>

      {data.projects.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          <Card><p className="text-[12px] sm:text-[12.5px] text-ink-soft">Objectif total</p><p className="font-display text-[17px] sm:text-[20px] font-semibold tnum break-words">{formatFCFA(totals.target)}</p></Card>
          <Card><p className="text-[12px] sm:text-[12.5px] text-ink-soft">Déjà réuni</p><p className="font-display text-[17px] sm:text-[20px] font-semibold tnum text-income break-words">{formatFCFA(totals.saved)}</p></Card>
          <Card className="col-span-2 sm:col-span-1"><p className="text-[12px] sm:text-[12.5px] text-ink-soft">Reste à réunir</p><p className="font-display text-[17px] sm:text-[20px] font-semibold tnum text-ochre break-words">{formatFCFA(totals.remaining)}</p></Card>
        </div>
      )}

      {data.projects.length === 0 ? (
        <Card>
          <EmptyState
            icon="lucide:target"
            title="Aucun projet pour l’instant"
            hint="Un téléphone, des vêtements, un voyage… crée un projet et alimente-le au fil des semaines."
            action={<Button onClick={openCreate}>Créer un projet</Button>}
          />
        </Card>
      ) : (
        <div className="grid sm:grid-cols-2 gap-4">
          {data.projects.map((p) => {
            const prog = projectProgress(data, p.id)
            const done = prog.pct >= 100
            const contributions = data.projectContributions.filter((c) => c.project_id === p.id).sort((a, b) => b.date.localeCompare(a.date))
            return (
              <Card key={p.id} className="!p-5 flex flex-col">
                <div className="flex items-start justify-between mb-4">
                  <div className="flex items-center gap-3">
                    <span className="w-11 h-11 rounded-[10px] flex items-center justify-center" style={{ backgroundColor: p.color + '1A', color: p.color }}>
                      <Icon icon={p.icon || 'lucide:target'} width={22} height={22} />
                    </span>
                    <div>
                      <p className="font-display text-[17px] font-semibold">{p.name}</p>
                      {p.deadline && <p className="text-[12px] text-ink-faint">avant le {formatDate(p.deadline)}</p>}
                    </div>
                  </div>
                  <button onClick={() => setConfirmProject(p)} className="pressable w-8 h-8 rounded-full flex items-center justify-center text-ink-faint hover:text-clay" aria-label="Supprimer">
                    <Icon icon="lucide:trash-2" width={15} height={15} />
                  </button>
                </div>
                <div className="flex items-end justify-between gap-2 mb-1.5">
                  <span className="font-display text-[21px] sm:text-[26px] font-semibold tnum">{formatFCFA(prog.saved)}</span>
                  <span className="text-[12.5px] sm:text-[13px] text-ink-soft tnum">sur {formatFCFA(prog.target)} · {Math.round(prog.pct)}%</span>
                </div>
                <ProgressBar value={prog.saved} max={prog.target} color={p.color} label={`Progression ${p.name}`} />
                <p className="text-[13px] mt-2 mb-4">
                  {done
                    ? <span className="text-income font-medium">Projet financé : tu peux l’acheter.</span>
                    : <span className="text-ink-soft">Reste <span className="font-display font-semibold tnum text-ochre">{formatFCFA(prog.target - prog.saved)}</span> à réunir.</span>}
                </p>
                <div className="mt-auto flex gap-2">
                  <Button variant="secondary" className="flex-1" icon="lucide:plus" onClick={() => { setFeedOpen(p.id); setFeedDate(todayISO()); setErr('') }}>Alimenter</Button>
                  <Button variant="secondary" icon="lucide:pencil" onClick={() => openEdit(p)} aria-label="Modifier le projet" />
                </div>
                {contributions.length > 0 && (
                  <ul className="mt-4 space-y-1.5 border-t border-border pt-3">
                    {contributions.slice(0, 4).map((c) => (
                      <li key={c.id} className="flex items-center justify-between text-[12.5px]">
                        <span className="text-ink-soft">{formatDate(c.date)}{c.note ? ` · ${c.note}` : ''}</span>
                        <span className="flex items-center gap-2">
                          <span className="font-display tnum font-medium">+{formatFCFA(Number(c.amount))}</span>
                          <button onClick={async () => { try { await deleteContribution(c.id); toast.success('Contribution retirée'); refresh() } catch { toast.error('Suppression impossible') } }} className="pressable text-ink-faint hover:text-clay" aria-label="Supprimer">
                            <Icon icon="lucide:x" width={13} height={13} />
                          </button>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            )
          })}
        </div>
      )}

      {/* Création */}
      <Modal open={createOpen} onClose={() => { setCreateOpen(false); setEditing(null) }} title={editing ? 'Modifier le projet' : 'Nouveau projet'}>
        <div className="space-y-4">
          <Field label="Qu’est-ce que tu veux ?">
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="ex. Téléphone" autoFocus />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Montant cible"><Input inputMode="numeric" value={target} onChange={(e) => setTarget(e.target.value)} placeholder="100 000" /></Field>
            <Field label="Échéance"><Input type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} /></Field>
          </div>
          <Field label="Icône">
            <div className="flex flex-wrap gap-2">
              {PROJECT_ICONS.map((ic) => (
                <button key={ic} type="button" onClick={() => setIcon(ic)} aria-pressed={icon === ic} aria-label={ic.replace('lucide:', '')}
                  className={`pressable w-10 h-10 rounded-[8px] border flex items-center justify-center ${icon === ic ? 'border-accent bg-accent/10 text-accent' : 'border-border text-ink-soft hover:border-ink-soft'}`}>
                  <Icon icon={ic} width={18} height={18} aria-hidden="true" />
                </button>
              ))}
            </div>
          </Field>
          <Field label="Couleur">
            <div className="flex gap-2">
              {PROJECT_COLORS.map((c) => (
                <button key={c} type="button" onClick={() => setColor(c)} aria-pressed={color === c}
                  className={`pressable w-8 h-8 rounded-full border-2 ${color === c ? 'border-ink scale-110' : 'border-transparent'}`} style={{ backgroundColor: c }} aria-label={`Couleur ${c}`} />
              ))}
            </div>
          </Field>
          {err && <p role="alert" className="text-[13px] text-clay">{err}</p>}
          <Button className="w-full" onClick={create} disabled={busy}>{editing ? 'Enregistrer' : 'Créer le projet'}</Button>
        </div>
      </Modal>

      {/* Alimentation */}
      <Modal open={feedOpen !== null} onClose={() => setFeedOpen(null)} title="Alimenter le projet">
        <div className="space-y-4">
          <Field label="Depuis">
            <Select value={fromEnv} onChange={(e) => setFromEnv(e.target.value)}>
              <option value="">Non réparti ({formatFCFA(Math.max(0, unallocated))} dispo)</option>
              {data.envelopes.map((env) => (
                <option key={env.id} value={env.id}>
                  {env.name} ({formatFCFA(Math.max(0, balancesAll.get(env.id) ?? 0))} dispo)
                </option>
              ))}
            </Select>
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Montant"><Input inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0" autoFocus /></Field>
            <Field label="Date"><Input type="date" value={feedDate} onChange={(e) => setFeedDate(e.target.value)} /></Field>
          </div>
          <Field label="Note (optionnel)"><Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="ex. Cette semaine" /></Field>
          {err && <p role="alert" className="text-[13px] text-clay">{err}</p>}
          <Button className="w-full" onClick={feed} disabled={busy}>Transférer vers le projet</Button>
        </div>
      </Modal>

      <ConfirmDialog
        open={confirmProject !== null}
        onClose={() => setConfirmProject(null)}
        onConfirm={removeProject}
        busy={busy}
        title="Supprimer ce projet ?"
        message={confirmProject ? `« ${confirmProject.name} » et son historique de contributions seront supprimés. Cette action est définitive.` : ''}
      />
    </div>
  )
}
