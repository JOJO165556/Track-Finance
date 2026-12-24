import { useEffect, useId, type ReactNode, type ButtonHTMLAttributes, type InputHTMLAttributes, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react'
import { Icon } from '@iconify/react'

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <div className={`min-w-0 bg-surface border border-border rounded-[10px] p-4 sm:p-5 ${className}`}>
      {children}
    </div>
  )
}

export function CardTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 mb-4">
      <h3 className="font-display text-[19px] font-semibold tracking-tight">{children}</h3>
      {action}
    </div>
  )
}

type BtnVariant = 'primary' | 'secondary' | 'ghost' | 'danger'
interface BtnProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: BtnVariant
  icon?: string
}
const btnStyles: Record<BtnVariant, string> = {
  primary: 'bg-accent text-white hover:bg-accent-deep',
  secondary: 'bg-surface border border-border text-ink hover:border-ink-soft',
  ghost: 'text-ink-soft hover:text-ink hover:bg-paper',
  danger: 'border border-clay/40 text-clay hover:bg-clay/10',
}
export function Button({ variant = 'primary', icon, className = '', children, ...rest }: BtnProps) {
  return (
    <button
      className={`pressable inline-flex items-center justify-center gap-2 rounded-[10px] px-4 py-3 text-[15px] font-semibold transition-colors disabled:opacity-50 disabled:pointer-events-none ${btnStyles[variant]} ${className}`}
      {...rest}
    >
      {icon && <Icon icon={icon} width={18} height={18} aria-hidden="true" />}
      {children}
    </button>
  )
}

export function Field({ label, hint, error, children }: { label: string; hint?: string; error?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="block text-[14.5px] font-medium text-ink-soft mb-1.5">{label}</span>
      {children}
      {hint && !error && <span className="block text-[13px] text-ink-faint mt-1">{hint}</span>}
      {error && <span className="block text-[13px] text-clay mt-1">{error}</span>}
    </label>
  )
}

const inputCls =
  'w-full rounded-[10px] border border-border bg-surface px-4 py-3 text-[16px] text-ink placeholder:text-ink-faint focus:outline-none focus:border-cobalt focus:ring-2 focus:ring-cobalt/15 transition-shadow'

export function Input(props: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={`${inputCls} ${props.className ?? ''}`} />
}
export function Select(props: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} className={`${inputCls} ${props.className ?? ''}`} />
}
export function Textarea(props: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...props} className={`${inputCls} ${props.className ?? ''}`} />
}

export function Badge({ children, color }: { children: ReactNode; color?: string }) {
  return (
    <span
      className="inline-flex items-center rounded-full px-2.5 py-0.5 text-[12px] font-medium"
      style={{ backgroundColor: color ? color + '1A' : 'var(--color-line)', color: color ?? 'var(--color-ink-soft)' }}
    >
      {children}
    </span>
  )
}

export function ProgressBar({ value, max, color, label }: { value: number; max: number; color: string; label?: string }) {
  const pct = max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0
  return (
    <div
      className="h-2 w-full rounded-full bg-line overflow-hidden"
      role="progressbar"
      aria-label={label}
      aria-valuenow={Math.round(pct)}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div className="h-full rounded-full transition-all duration-300" style={{ width: `${pct}%`, backgroundColor: color }} />
    </div>
  )
}

export function EmptyState({ icon, title, hint, action }: { icon: string; title: string; hint?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-10 px-4">
      <div className="w-12 h-12 rounded-full bg-paper border border-border flex items-center justify-center mb-4">
        <Icon icon={icon} width={22} height={22} className="text-ink-faint" />
      </div>
      <p className="font-display text-[18px] font-semibold">{title}</p>
      {hint && <p className="text-[14.5px] text-ink-soft mt-1.5 max-w-[320px]">{hint}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  )
}

export function Stat({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: 'income' | 'expense' | 'accent' }) {
  const toneCls = tone === 'income' ? 'text-income' : tone === 'expense' ? 'text-expense' : tone === 'accent' ? 'text-accent' : ''
  return (
    <div className="min-w-0">
      <p className="text-[13.5px] sm:text-[14px] text-ink-soft leading-snug">{label}</p>
      <p className={`font-display text-[20px] sm:text-[26px] lg:text-[28px] font-semibold leading-tight tracking-tight tnum mt-1 break-words ${toneCls}`}>{value}</p>
      {sub && <p className="text-[12.5px] sm:text-[13px] text-ink-faint mt-1">{sub}</p>}
    </div>
  )
}

export function ConfirmDialog({
  open, onClose, onConfirm, title, message, confirmLabel = 'Supprimer', busy,
}: {
  open: boolean
  onClose: () => void
  onConfirm: () => void | Promise<void>
  title: string
  message: string
  confirmLabel?: string
  busy?: boolean
}) {
  if (!open) return null
  return (
    <Modal open={open} onClose={onClose} title={title}>
      <p className="text-[14px] text-ink-soft mb-6">{message}</p>
      <div className="flex gap-3">
        <Button variant="secondary" className="flex-1" onClick={onClose} disabled={busy}>Annuler</Button>
        <Button variant="danger" className="flex-1" onClick={onConfirm} disabled={busy}>
          {busy ? 'Un instant…' : confirmLabel}
        </Button>
      </div>
    </Modal>
  )
}

export function Modal({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  const titleId = useId()

  useEffect(() => {
    if (!open) return
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = prevOverflow
      document.removeEventListener('keydown', onKey)
    }
  }, [open, onClose])

  if (!open) return null
  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
    >
      <div className="absolute inset-0 bg-ink/40 backdrop-blur-[2px]" onClick={onClose} />
      <div className={`relative w-full ${wide ? 'sm:max-w-2xl' : 'sm:max-w-md'} bg-surface border border-border rounded-t-[16px] sm:rounded-[14px] max-h-[92vh] overflow-y-auto`}>
        <div className="flex items-center justify-between px-5 py-4 border-b border-border sticky top-0 bg-surface z-10">
          <h2 id={titleId} className="font-display text-[20px] font-semibold">{title}</h2>
          <button onClick={onClose} aria-label="Fermer" className="pressable w-10 h-10 rounded-full flex items-center justify-center text-ink-soft hover:bg-paper hover:text-ink">
            <Icon icon="lucide:x" width={20} height={20} />
          </button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  )
}
