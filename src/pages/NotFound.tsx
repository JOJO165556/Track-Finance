import { Link } from 'react-router-dom'
import { Icon } from '@iconify/react'

export function NotFound() {
  return (
    <div className="min-h-screen bg-bg flex items-center justify-center px-4">
      <div className="text-center max-w-sm">
        <p className="font-display text-[88px] font-semibold text-border leading-none select-none">404</p>
        <h1 className="font-display text-[24px] font-semibold -mt-4 mb-2">Page introuvable</h1>
        <p className="text-[14px] text-ink-soft mb-8">Cette page n’existe pas ou a été déplacée.</p>
        <div className="flex gap-3 justify-center">
          <Link to="/" className="pressable inline-flex items-center gap-2 rounded-[8px] bg-accent text-white px-5 py-2.5 text-[14px] font-medium">
            <Icon icon="lucide:house" width={16} height={16} /> Retour à l’accueil
          </Link>
          <Link to="/operations" className="pressable inline-flex items-center gap-2 rounded-[8px] bg-surface border border-border px-5 py-2.5 text-[14px] font-medium">
            <Icon icon="lucide:plus" width={16} height={16} /> Ajouter une dépense
          </Link>
        </div>
      </div>
    </div>
  )
}
