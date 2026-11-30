import type { Lookup, Visit, VisitStatus } from '@/lib/types'

/** Colours shared by badges and the calendar (Google Calendar habit: planned = orange, confirmed = purple). */
// bg/fg: badges · solid/text: calendar events (planned = light orange, confirmed = purple)
export const STATUS_COLORS: Record<VisitStatus, { bg: string; fg: string; solid: string; text: string }> = {
  planned:   { bg: '#FFEDD5', fg: '#C2410C', solid: '#FDBA74', text: '#7C2D12' },
  confirmed: { bg: '#EDE9FE', fg: '#6D28D9', solid: '#8B5CF6', text: '#FFFFFF' },
  done:      { bg: '#F3F4F6', fg: '#4B5563', solid: '#D1D5DB', text: '#374151' },
  cancelled: { bg: '#FEE2E2', fg: '#B91C1C', solid: '#FCA5A5', text: '#7F1D1D' },
  postponed: { bg: '#FEF3C7', fg: '#92400E', solid: '#FCD34D', text: '#78350F' },
}

/** Status from the dates, unless the visit was cancelled / postponed by hand. */
export function deriveStatus(
  v: Pick<Visit, 'planned_date' | 'confirmed_date' | 'completed_date'>,
  manual: VisitStatus | null,
): VisitStatus {
  if (manual === 'cancelled' || manual === 'postponed') return manual
  if (v.completed_date) return 'done'
  if (v.confirmed_date) return 'confirmed'
  return 'planned'
}

/** Date the visit starts on the calendar: confirmed (ticket) date, else planned date. */
export function visitStart(v: Pick<Visit, 'planned_date' | 'confirmed_date'>): string | null {
  return v.confirmed_date ?? v.planned_date
}

/**
 * Default commission % for a new treatment row:
 * stage default (Revision = 0) → patient's source default → 20.
 */
export function defaultRate(stage: Lookup | undefined, source: Lookup | undefined): number {
  if (stage?.extra?.default_rate != null) return Number(stage.extra.default_rate)
  if (source?.extra?.default_rate != null) return Number(source.extra.default_rate)
  return 20
}

export function money(n: number | null | undefined, cur?: Lookup): string {
  if (n == null) return ''
  const s = n.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  const sym = cur?.extra?.symbol as string | undefined
  return sym ? `${sym}${s}` : s
}

/** Sum amounts per currency id → [{currencyId, total}] (currencies are never mixed). */
export function sumByCurrency<T>(rows: T[], currency: (r: T) => number | null, amount: (r: T) => number | null) {
  const m = new Map<number, number>()
  for (const r of rows) {
    const c = currency(r)
    const a = amount(r)
    if (c == null || a == null) continue
    m.set(c, (m.get(c) ?? 0) + a)
  }
  return [...m.entries()].map(([currencyId, total]) => ({ currencyId, total }))
}
