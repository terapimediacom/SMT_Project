'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { fetchRates, fetchTcmb, findRate, tcmbAsRates, type TcmbBulletin } from '@/components/ExchangeRates'
import { useLookups } from '@/lib/lookups'
import type { ExchangeRate } from '@/lib/types'

/**
 * Display currency: every amount is converted into ONE chosen currency (today's TCMB rates first,
 * then the rates stored in Admin). Amounts whose currency has no rate are reported as `missing`
 * instead of being silently dropped.
 */
export function useFx() {
  const { list, byId } = useLookups()
  const [stored, setStored] = useState<ExchangeRate[]>([])
  const [tcmb, setTcmb] = useState<TcmbBulletin | null>(null)
  const [ready, setReady] = useState(false)
  const [target, setTargetState] = useState<number | null>(null)

  useEffect(() => {
    let alive = true
    Promise.all([fetchRates(), fetchTcmb()]).then(([r, b]) => {
      if (!alive) return
      setStored(r); setTcmb(b); setReady(true)
      const saved = Number(localStorage.getItem('smt-display-currency'))
      if (saved) setTargetState(saved)
    })
    return () => { alive = false }
  }, [])

  const code = useCallback((c: string) => list('currency').find((x) => x.code === c)?.id, [list])
  const targetId = target ?? code('GBP') ?? null
  const tryId = code('TRY') ?? null
  const live = useMemo(() => tcmbAsRates(tcmb, code), [tcmb, code])

  const setTarget = (id: number) => { setTargetState(id); localStorage.setItem('smt-display-currency', String(id)) }

  /** amount in `fromId` → amount in the display currency (null when no rate is known). */
  const convert = useCallback((amount: number, fromId: number | null): number | null => {
    if (fromId == null || targetId == null) return null
    const r = findRate(live, fromId, targetId, tryId) ?? findRate(stored, fromId, targetId, tryId)
    return r == null ? null : amount * r
  }, [live, stored, targetId, tryId])

  /** How many `toId` units one `fromId` unit buys today (TCMB first, then stored rates). */
  const rate = useCallback((fromId: number | null, toId: number | null): number | null => {
    if (fromId == null || toId == null) return null
    return findRate(live, fromId, toId, tryId) ?? findRate(stored, fromId, toId, tryId)
  }, [live, stored, tryId])

  /** Sum rows of mixed currencies into the display currency; lists currencies that could not be converted. */
  const sum = useCallback(<T,>(rows: T[], cur: (r: T) => number | null, amount: (r: T) => number) => {
    let total = 0
    const missing = new Set<number>()
    for (const r of rows) {
      const a = amount(r)
      if (!a) continue
      const c = cur(r)
      const v = convert(a, c)
      if (v == null) { if (c != null) missing.add(c) } else total += v
    }
    return { total, missing: [...missing] }
  }, [convert])

  return { ready, targetId, target: byId(targetId), setTarget, convert, rate, sum, tcmbDate: tcmb?.date ?? null }
}

export type Fx = ReturnType<typeof useFx>

/** Compact money in the display currency: £12,345 (no decimals above 1,000). */
export function fmtMoney(n: number | null | undefined, symbol = '') {
  if (n == null) return '—'
  const abs = Math.abs(n)
  const s = abs.toLocaleString('en-GB', { minimumFractionDigits: abs >= 1000 ? 0 : 2, maximumFractionDigits: abs >= 1000 ? 0 : 2 })
  return `${n < 0 ? '−' : ''}${symbol}${s}`
}

/** Segmented currency switch (GBP · EUR · USD · TRY) for the display currency. */
export function CurrencyPicker({ fx, codes = ['GBP', 'EUR', 'USD', 'TRY'] }: { fx: Fx; codes?: string[] }) {
  const { list } = useLookups()
  const items = codes.map((c) => list('currency').find((x) => x.code === c)).filter((x): x is NonNullable<typeof x> => !!x)
  return (
    <div className="flex items-center gap-1 rounded-lg p-1" style={{ background: 'var(--bg)', border: '1px solid var(--border)' }}>
      {items.map((c) => {
        const on = c.id === fx.targetId
        return (
          <button key={c.id} onClick={() => fx.setTarget(c.id)} className="rounded-md px-2.5 py-1 text-xs font-semibold transition-all"
            style={{ background: on ? 'var(--brand)' : 'transparent', color: on ? '#fff' : '#6B7280' }}>
            {(c.extra?.symbol as string) ?? ''} {c.code}
          </button>
        )
      })}
    </div>
  )
}
