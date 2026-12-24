import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Icon } from '@iconify/react'
import { db } from '../lib/neon'
import { Button, Card, Field, Input } from '../components/ui'

export function Auth({ mode }: { mode: 'login' | 'signup' }) {
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  if (!db) {
    return (
      <div className="min-h-screen bg-bg flex items-center justify-center px-4">
        <Card className="w-full max-w-sm !p-8 text-center">
          <h1 className="font-display text-[22px] font-semibold mb-2">Service indisponible</h1>
          <p className="text-[14px] text-ink-soft">La connexion au serveur n’est pas configurée.</p>
        </Card>
      </div>
    )
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true); setError('')
    try {
      const res = mode === 'signup'
        ? await db!.auth.signUp.email({ email, password, name: name.trim() || email.split('@')[0] })
        : await db!.auth.signIn.email({ email, password })
      if (res && typeof res === 'object' && 'error' in res && res.error) {
        const errObj = res.error as { message?: string }
        throw new Error(errObj.message ?? 'Invalid credentials')
      }
      navigate('/')
    } catch (err) {
      const msg = err instanceof Error ? err.message : ''
      setError(msg.includes('credentials') || msg.includes('Invalid') ? 'Email ou mot de passe incorrect.' : 'Une erreur est survenue. Réessaie.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="min-h-screen bg-bg flex items-center justify-center px-4">
      <Card className="w-full max-w-sm !p-8">
        <div className="flex items-center gap-2.5 mb-8">
          <div className="w-10 h-10 rounded-[10px] bg-ink flex items-center justify-center">
            <Icon icon="lucide:chart-line" width={20} height={20} className="text-[#e8b44a]" />
          </div>
          <div>
            <p className="font-display font-semibold text-[18px] leading-none">Track Finance</p>
            <p className="text-[12px] text-ink-faint mt-1">Tes finances, en clair</p>
          </div>
        </div>
        <h1 className="font-display text-[24px] font-semibold mb-1">
          {mode === 'login' ? 'Bon retour' : 'Créer ton compte'}
        </h1>
        <p className="text-[13.5px] text-ink-soft mb-6">
          {mode === 'login' ? 'Connecte-toi pour retrouver ton budget.' : 'Un email et un mot de passe, c’est tout.'}
        </p>
        <form onSubmit={submit} className="space-y-4">
          {mode === 'signup' && (
            <Field label="Prénom ou pseudo">
              <Input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
            </Field>
          )}
          <Field label="Email">
            <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
          </Field>
          <Field label="Mot de passe">
            <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} />
          </Field>
          {error && <p role="alert" className="text-[13px] text-clay">{error}</p>}
          <Button type="submit" className="w-full" disabled={busy}>
            {busy ? 'Un instant…' : mode === 'login' ? 'Se connecter' : 'Créer le compte'}
          </Button>
        </form>
        <p className="text-[13px] text-ink-soft mt-5 text-center">
          {mode === 'login' ? (
            <>Pas encore de compte ? <Link to="/inscription" className="text-accent font-medium hover:underline">Créer un compte</Link></>
          ) : (
            <>Déjà inscrit ? <Link to="/connexion" className="text-accent font-medium hover:underline">Se connecter</Link></>
          )}
        </p>
      </Card>
    </div>
  )
}
