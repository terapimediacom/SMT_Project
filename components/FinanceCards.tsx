'use client'

import { useLang } from '@/lib/i18n'
import { showName, useLookups } from '@/lib/lookups'
import { type Balance, groupBalances } from '@/lib/finance'
import { money } from '@/lib/visits'

/** One card per currency: Expected · Earned · Collected · To be collected (+ optional expenses / net). */
export function FinanceCards({ balances, expensesPaid }: {
  balances: Balance[]
  /** currencyId → expenses paid in that currency (dashboard only) */
  expensesPaid?: Map<number, number>
}) {
  const { t, lang } = useLang()
  const { byId, list } = useLookups()
  const groups = groupBalances(balances, (b) => String(b.currencyId))
  const currencyIds = new Set<number>([...groups.keys()].map(Number))
  expensesPaid?.forEach((_, k) => currencyIds.add(k))
  const ordered = list('currency').filter((c) => currencyIds.has(c.id))

  if (!ordered.length) return null

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
      {ordered.map((c) => {
        const g = groups.get(String(c.id)) ?? { expected: 0, earned: 0, paid: 0, remaining: 0, price: 0 }
        const exp = expensesPaid?.get(c.id)
        const cells: [string, number, string?][] = [
          [t.expected, g.expected, '#9CA3AF'],
          [t.earned, g.earned],
          [t.collected, g.paid, '#15803D'],
          [t.toBeCollected, g.remaining, g.remaining > 0 ? '#C2410C' : undefined],
        ]
        if (expensesPaid) {
          cells.push([t.expensesPaid, exp ?? 0, '#B91C1C'])
          cells.push([t.net, g.paid - (exp ?? 0), 'var(--brand)'])
        }
        return (
          <div key={c.id} className="card p-4">
            <div className="mb-3 text-sm font-semibold" style={{ color: '#4B5563' }}>{showName(c, lang)}</div>
            <div className={`grid gap-3 ${expensesPaid ? 'grid-cols-3' : 'grid-cols-2 sm:grid-cols-4'}`}>
              {cells.map(([label, value, color]) => (
                <div key={label}>
                  <div className="text-xs" style={{ color: '#6B7280' }}>{label}</div>
                  <div className="text-lg font-semibold" style={{ color }}>{money(value, byId(c.id))}</div>
                </div>
              ))}
            </div>
          </div>
        )
      })}
    </div>
  )
}
