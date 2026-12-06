'use client'

import { useMemo } from 'react'
import { useLang } from '@/lib/i18n'
import type { FinVisit } from '@/lib/finance'
import type { VisitStatus } from '@/lib/types'
import { STATUS_COLORS, visitStart } from '@/lib/visits'

const ORDER: VisitStatus[] = ['done', 'confirmed', 'planned'] // bottom → top

export function monthRange(from: string, count: number): string[] {
  const [y, m] = from.split('-').map(Number)
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(Date.UTC(y, m - 1 + i, 1))
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`
  })
}

export function shiftMonth(ym: string, n: number) {
  return monthRange(ym, n + 1)[n] ?? ym
}

/** Unique patients arriving per month (by visit start date), split by visit status. */
export function arrivalsByMonth(visits: FinVisit[]) {
  const m = new Map<string, Record<VisitStatus, Set<number>> & { all: Set<number> }>()
  for (const v of visits) {
    if (v.status === 'cancelled' || v.status === 'postponed') continue
    const key = visitStart(v)?.slice(0, 7)
    if (!key) continue
    let row = m.get(key)
    if (!row) {
      row = { planned: new Set(), confirmed: new Set(), done: new Set(), cancelled: new Set(), postponed: new Set(), all: new Set() }
      m.set(key, row)
    }
    row[v.status].add(v.patient_id)
    row.all.add(v.patient_id)
  }
  return m
}

const MONTHS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const MONTHS_TR = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara']

export function monthLabel(ym: string, lang: string) {
  const [y, m] = ym.split('-').map(Number)
  return `${(lang === 'tr' ? MONTHS_TR : MONTHS_EN)[m - 1]} ${String(y).slice(2)}`
}

/** Column chart: one column per month, stacked done / confirmed / planned; the number on top is unique patients. */
export function MonthlyArrivals({ visits, months, current, counts }: { visits: FinVisit[]; months: string[]; current: string; counts?: Partial<Record<VisitStatus, number>> }) {
  const { t, lang } = useLang()
  const data = useMemo(() => arrivalsByMonth(visits), [visits])
  const max = Math.max(1, ...months.map((m) => data.get(m)?.all.size ?? 0))

  return (
    <div>
      <div className="mb-3 flex flex-wrap gap-3 text-xs" style={{ color: '#4B5563' }}>
        {[...ORDER].reverse().map((s) => (
          <span key={s} className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm" style={{ background: STATUS_COLORS[s].solid }} />{t.statusLabels[s]}{counts?.[s] != null && <span className="font-semibold tabular-nums" style={{ color: '#374151' }}>({counts[s]})</span>}
          </span>
        ))}
      </div>
      <div className="flex h-48 items-end gap-1.5 border-b" style={{ borderColor: 'var(--border)' }}>
        {months.map((m) => {
          const row = data.get(m)
          const total = row?.all.size ?? 0
          const parts = ORDER.map((s) => ({ s, n: row?.[s].size ?? 0 })).filter((p) => p.n > 0)
          const partsTotal = parts.reduce((a, p) => a + p.n, 0) || 1
          return (
            <div key={m} className="group flex h-full min-w-0 flex-1 flex-col items-center justify-end"
              title={`${monthLabel(m, lang)} · ${total} ${t.patients.toLowerCase()}\n${ORDER.map((s) => `${t.statusLabels[s]}: ${row?.[s].size ?? 0}`).join(' · ')}`}>
              <span className="mb-1 text-xs font-semibold tabular-nums" style={{ color: total ? '#374151' : '#D1D5DB' }}>{total}</span>
              <div className="flex w-full max-w-10 flex-col-reverse gap-[2px] overflow-hidden rounded-t group-hover:opacity-85"
                style={{ height: `${(total / max) * 85}%`, minHeight: total ? 3 : 0 }}>
                {parts.map((p) => (
                  <div key={p.s} style={{ flex: p.n / partsTotal, background: STATUS_COLORS[p.s].solid }} />
                ))}
              </div>
            </div>
          )
        })}
      </div>
      <div className="mt-1.5 flex gap-1.5">
        {months.map((m) => (
          <div key={m} className="min-w-0 flex-1 truncate text-center text-[11px]"
            style={{ color: m === current ? 'var(--brand)' : '#6B7280', fontWeight: m === current ? 700 : 400 }}>
            {monthLabel(m, lang)}
          </div>
        ))}
      </div>
    </div>
  )
}
