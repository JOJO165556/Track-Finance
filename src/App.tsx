import { lazy, Suspense, useEffect, useRef } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { Toaster } from 'sonner'
import { neonConfigured } from './lib/neon'
import { useAuth, useFinanceData, useUserId } from './hooks/useFinance'
import { DEFAULT_ENVELOPES } from './lib/finance'
import { addEnvelope } from './lib/repository'
import { Layout } from './components/Layout'
import { Accueil } from './pages/Accueil'
import { NotFound } from './pages/NotFound'
import { Setup } from './pages/Setup'

const Operations = lazy(() => import('./pages/Operations').then((m) => ({ default: m.Operations })))
const Budget = lazy(() => import('./pages/Budget').then((m) => ({ default: m.Budget })))
const Epargne = lazy(() => import('./pages/Epargne').then((m) => ({ default: m.Epargne })))
const Projets = lazy(() => import('./pages/Projets').then((m) => ({ default: m.Projets })))
const Rapports = lazy(() => import('./pages/Rapports').then((m) => ({ default: m.Rapports })))
const Auth = lazy(() => import('./pages/Auth').then((m) => ({ default: m.Auth })))
import { Icon } from '@iconify/react'

function LoadingScreen() {
  return (
    <div className="min-h-screen bg-bg flex items-center justify-center">
      <Icon icon="lucide:loader-circle" width={28} height={28} className="text-ink-faint animate-spin" />
    </div>
  )
}

function AuthedApp() {
  const { data: session, isPending } = useAuth()
  const userId = useUserId()
  const { data, isLoading } = useFinanceData(session ? userId : undefined)
  const seeded = useRef(false)

  // Seed des enveloppes par défaut à la première utilisation
  useEffect(() => {
    if (!session || isLoading || seeded.current) return
    if (data.envelopes.length === 0) {
      seeded.current = true
      Promise.all(
        DEFAULT_ENVELOPES.map((e) => addEnvelope({ name: e.name, type: e.type, color: e.color, icon: e.icon }))
      ).catch(() => { seeded.current = false })
    } else {
      seeded.current = true
    }
  }, [session, isLoading, data.envelopes.length])

  if (isPending) return <LoadingScreen />

  return (
    <Routes>
      <Route path="/connexion" element={session ? <Navigate to="/" replace /> : <Suspense fallback={<LoadingScreen />}><Auth mode="login" /></Suspense>} />
      <Route path="/inscription" element={session ? <Navigate to="/" replace /> : <Suspense fallback={<LoadingScreen />}><Auth mode="signup" /></Suspense>} />
      {session ? (
        <Route element={<Layout />}>
          <Route path="/" element={<Accueil />} />
          <Route path="/operations" element={<Suspense fallback={<LoadingScreen />}><Operations /></Suspense>} />
          <Route path="/budget" element={<Suspense fallback={<LoadingScreen />}><Budget /></Suspense>} />
          <Route path="/epargne" element={<Suspense fallback={<LoadingScreen />}><Epargne /></Suspense>} />
          <Route path="/projets" element={<Suspense fallback={<LoadingScreen />}><Projets /></Suspense>} />
          <Route path="/rapports" element={<Suspense fallback={<LoadingScreen />}><Rapports /></Suspense>} />
          <Route path="*" element={<NotFound />} />
        </Route>
      ) : (
        <Route path="*" element={<Navigate to="/connexion" replace />} />
      )}
    </Routes>
  )
}

export default function App() {
  if (!neonConfigured) return <Setup />
  return (
    <BrowserRouter>
      <AuthedApp />
      <Toaster
        position="bottom-right"
        toastOptions={{
          style: {
            background: 'var(--color-surface)',
            border: '1px solid var(--color-line)',
            borderRadius: '10px',
            color: 'var(--color-ink)',
            fontFamily: 'var(--font-sans)',
            fontSize: '14px',
          },
        }}
      />
    </BrowserRouter>
  )
}
