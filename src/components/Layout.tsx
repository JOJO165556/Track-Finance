import { useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { Icon } from '@iconify/react'
import { useAuth } from '../hooks/useFinance'
import { db } from '../lib/neon'
import { clearSnapshot } from '../lib/cache'
import { ConfirmDialog } from './ui'

const navItems = [
  { to: '/', label: 'Accueil', icon: 'lucide:house', end: true },
  { to: '/gestion', label: 'Mon argent', icon: 'lucide:wallet' },
  { to: '/epargne', label: 'Épargne', icon: 'lucide:piggy-bank' },
  { to: '/projets', label: 'Projets', icon: 'lucide:target' },
  { to: '/rapports', label: 'Rapports', icon: 'lucide:chart-column' },
]

export function Layout() {
  const { data: session } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [confirmLogout, setConfirmLogout] = useState(false)

  const signOut = async () => {
    setConfirmLogout(false)
    clearSnapshot()
    await db?.auth.signOut()
    navigate('/connexion')
  }

  return (
    <div className="min-h-screen print:min-h-0 bg-bg print:bg-white text-fg">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[60] focus:rounded-[8px] focus:bg-accent focus:px-4 focus:py-2 focus:text-white focus:text-[14px] focus:font-medium"
      >
        Aller au contenu principal
      </a>
      {/* Sidebar desktop */}
      <aside className="hidden md:flex print:hidden flex-col fixed inset-y-0 left-0 w-60 border-r border-border bg-surface px-4 py-6 z-40">
        <NavLink to="/" className="flex items-center gap-2.5 px-2 py-1 mb-8 rounded-[8px] hover:bg-paper transition-colors">
          <div className="w-9 h-9 rounded-[9px] bg-ink flex items-center justify-center">
            <Icon icon="lucide:chart-line" width={18} height={18} className="text-[#e8b44a]" aria-hidden="true" />
          </div>
          <p className="font-display font-semibold text-[16px] leading-none">Track Finance</p>
        </NavLink>
        <nav className="flex-1 space-y-1" aria-label="Navigation principale">
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-[10px] px-3.5 py-3 text-[15.5px] font-medium transition-colors ${
                  isActive ? 'bg-ink text-paper' : 'text-ink-soft hover:bg-paper hover:text-ink'
                }`
              }
            >
              <Icon icon={item.icon} width={20} height={20} aria-hidden="true" />
              {item.label}
            </NavLink>
          ))}
        </nav>
        <div className="border-t border-border pt-4 mt-4">
          <p className="px-3 text-[12px] text-ink-faint truncate mb-2">{session?.user?.email ?? ''}</p>
          <button onClick={() => setConfirmLogout(true)} className="pressable flex items-center gap-3 w-full rounded-[8px] px-3 py-2 text-[13.5px] text-ink-soft hover:bg-paper hover:text-clay">
            <Icon icon="lucide:log-out" width={16} height={16} />
            Se déconnecter
          </button>
        </div>
      </aside>

      {/* Contenu */}
      <div className="md:pl-60 pb-24 md:pb-8 print:pl-0 print:pb-0">
        {/* Barre supérieure mobile : logo + déconnexion */}
        <header className="md:hidden print:hidden sticky top-0 z-40 bg-surface/95 backdrop-blur border-b border-border" style={{ paddingTop: 'env(safe-area-inset-top)' }}>
          <div className="flex items-center justify-between px-4 h-14">
            <NavLink to="/" className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-[8px] bg-ink flex items-center justify-center">
                <Icon icon="lucide:chart-line" width={16} height={16} className="text-[#e8b44a]" aria-hidden="true" />
              </div>
              <p className="font-display font-semibold text-[15px] leading-none">Track Finance</p>
            </NavLink>
            <button onClick={() => setConfirmLogout(true)} aria-label="Se déconnecter" className="pressable w-9 h-9 rounded-full flex items-center justify-center text-ink-soft hover:bg-paper hover:text-clay">
              <Icon icon="lucide:log-out" width={18} height={18} aria-hidden="true" />
            </button>
          </div>
        </header>
        <main id="main-content" className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-6 md:py-10 print:max-w-none print:p-0">
          <Outlet />
        </main>
      </div>

      {/* Bottom nav mobile */}
      <nav className="md:hidden print:hidden fixed bottom-0 inset-x-0 z-40 bg-surface/95 backdrop-blur border-t border-border" style={{ paddingBottom: 'env(safe-area-inset-bottom)' }} aria-label="Navigation mobile">
        <div className="grid grid-cols-5 h-[68px] px-1">
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `flex flex-col items-center justify-center gap-1 min-w-0 px-0.5 py-1 text-[11.5px] leading-tight font-semibold ${
                  isActive || (item.to === '/gestion' && (location.pathname === '/budget' || location.pathname === '/operations'))
                    ? 'text-accent'
                    : 'text-ink-faint'
                }`
              }
            >
              <Icon icon={item.icon} width={22} height={22} aria-hidden="true" />
              <span className="truncate max-w-full">{item.label}</span>
            </NavLink>
          ))}
        </div>
      </nav>

      <ConfirmDialog
        open={confirmLogout}
        onClose={() => setConfirmLogout(false)}
        onConfirm={signOut}
        title="Se déconnecter ?"
        message="Tu pourras te reconnecter avec ton compte. Tes données restent enregistrées."
        confirmLabel="Se déconnecter"
      />
    </div>
  )
}
