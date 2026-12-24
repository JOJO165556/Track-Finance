const fcfa = new Intl.NumberFormat('fr-FR', {
  style: 'currency',
  currency: 'XOF',
  maximumFractionDigits: 0,
})

export function formatFCFA(amount: number): string {
  return fcfa.format(amount)
}

export function formatDate(iso: string): string {
  // iso = YYYY-MM-DD ou datetime ISO -> DD-MM-YYYY
  if (/^\d{4}-\d{2}-\d{2}/.test(iso)) {
    const [y, m, d] = iso.slice(0, 10).split('-')
    return `${d}-${m}-${y}`
  }
  const dt = new Date(iso)
  const d = String(dt.getDate()).padStart(2, '0')
  const m = String(dt.getMonth() + 1).padStart(2, '0')
  return `${d}-${m}-${dt.getFullYear()}`
}

export function formatDateShort(iso: string): string {
  if (/^\d{4}-\d{2}-\d{2}/.test(iso)) {
    const [, m, d] = iso.slice(0, 10).split('-')
    return `${d}-${m}`
  }
  const dt = new Date(iso)
  const d = String(dt.getDate()).padStart(2, '0')
  const m = String(dt.getMonth() + 1).padStart(2, '0')
  return `${d}-${m}`
}

export function localISODate(date: Date = new Date()): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function todayISO(): string {
  return localISODate()
}

export function dayHeading(iso: string): string {
  const today = todayISO()
  if (iso === today) return `Aujourd’hui · ${formatDate(iso)}`
  const y = new Date()
  y.setDate(y.getDate() - 1)
  if (iso === localISODate(y)) return `Hier · ${formatDate(iso)}`
  return formatDate(iso)
}

/**
 * Parse un montant FCFA saisi : entier strictement positif.
 * Espaces insécables tolérés ; toute décimale non entière est refusée.
 */
export function parseAmountFCFA(raw: string): number | null {
  const s = raw.replace(/[\s\u00A0]/g, '')
  if (!s) return null
  const n = Number(s.replace(',', '.'))
  if (!Number.isFinite(n) || !Number.isInteger(n) || n <= 0) return null
  return n
}

/** Début (lundi) et fin (dimanche) de la semaine calendaire contenant `date`. */
export function weekBounds(date: Date = new Date()): { start: string; end: string } {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()))
  const day = d.getUTCDay() // 0 = dimanche
  const diffToMonday = day === 0 ? -6 : 1 - day
  d.setUTCDate(d.getUTCDate() + diffToMonday)
  const start = d.toISOString().slice(0, 10)
  const end = new Date(d.getTime() + 6 * 86400000).toISOString().slice(0, 10)
  return { start, end }
}

export function monthKey(date: Date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
}

export function yearKey(date: Date = new Date()): string {
  return String(date.getFullYear())
}

export function periodLabel(key: string, granularity: 'day' | 'week' | 'month' | 'year'): string {
  if (granularity === 'year') return key
  if (granularity === 'day') return formatDateShort(key)
  const [y, m] = key.split('-').map(Number)
  if (granularity === 'month') {
    return new Date(y, m - 1, 1).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })
  }
  // week: "Semaine du 22 déc."
  const monday = new Date(y, m - 1, Number(key.split('-')[2] ?? 1))
  return `Semaine du ${monday.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}`
}
