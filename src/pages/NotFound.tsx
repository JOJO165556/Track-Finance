import { Link } from 'react-router-dom'
import { Icon } from '@iconify/react'

export function NotFound() {
  return (
    <div className="min-h-[60vh] flex items-center justify-center px-4">
      <div className="text-center max-w-sm">
        <div className="w-12 h-12 rounded-full bg-paper border border-border flex items-center justify-center mx-auto mb-4">
          <Icon icon="lucide:compass" width={22} height={22} className="text-ink-faint" aria-hidden="true" />
        </div>
        <h1 className="font-display text-[24px] font-semibold mb-2">Page introuvable</h1>
        <p className="text-[14px] text-ink-soft mb-6">Cette page n’existe pas ou a été déplacée.</p>
        <Link to="/" className="pressable inline-flex items-center gap-2 rounded-[8px] bg-accent text-white px-5 py-2.5 text-[14px] font-medium hover:bg-accent-deep">
          <Icon icon="lucide:house" width={16} height={16} aria-hidden="true" /> Retour à l’accueil
        </Link>
      </div>
    </div>
  )
}
