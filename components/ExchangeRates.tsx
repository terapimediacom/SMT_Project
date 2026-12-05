'use client'

import { useCallback, useEffect, useState } from 'react'
import { Check, Landmark, Plus, Trash2 } from 'lucide-react'
import { LookupSelect } from '@/components/ui'
import { useLang } from '@/lib/i18n'
import { showName, useLookups } from '@/lib/lookups'
import { supabase } from '@/lib/supabase/client'
import type { ExchangeRate } from '@/lib/types'

export async function fetchRates() {
  const { data } = await supabase().from('exchange_rates').select('*').order('from_currency').order('to_currency')
  return (data ?? []) as ExchangeRate[]
}

/** Rate to convert 1 unit of `from` into `to`: direct pair, inverse pair, or cross rate through `pivot` (TRY). */
export function findRate(rates: ExchangeRate[], from: number, to: number, pivot?: number | null): number | null {
  if (from === to) return 1
  const direct = rates.find((r) => r.from_currency === from && r.to_currency === to)
  if (direct) return Number(direct.rate)
  const inverse = rates.find((r) => r.from_currency === to && r.to_currency === from)
  if (inverse && Number(inverse.rate)) return 1 / Number(inverse.rate)
  if (pivot != null && pivot !== from && pivot !== to) {
    const a = findRate(rates, from, pivot)
    const b = findRate(rates, to, pivot)
    if (a && b) return a / b
  }
  return null
}

export type TcmbBulletin = { date: string; rates: { currency: string; rate: number }[] }

export async function fetchTcmb(): Promise<TcmbBulletin | null> {
  try {
    const res = await fetch('/api/tcmb')
    return res.ok ? ((await res.json()) as TcmbBulletin) : null
  } catch { return null }
}

/** TCMB bulletin as X → TRY rows, so it can be mixed with (and win over) the stored rates. */
export function tcmbAsRates(b: TcmbBulletin | null, currencyId: (code: string) => number | undefined): ExchangeRate[] {
  const tryId = currencyId('TRY')
  if (!b || tryId == null) return []
  return b.rates.flatMap((r, i) => {
    const id = currencyId(r.currency)
    return id == null ? [] : [{ id: -1 - i, from_currency: id, to_currency: tryId, rate: r.rate, updated_at: b.date }]
  })
}

/** Admin → Exchange Rates: pulled from TCMB, or entered by hand. */
export function ExchangeRates() {
  const { t, lang } = useLang()
  const { list, byId } = useLookups()
  const [rates, setRates] = useState<ExchangeRate[]>([])
  const [from, setFrom] = useState<number | null>(null)
  const [to, setTo] = useState<number | null>(null)
  const [rate, setRate] = useState('')
  const [edits, setEdits] = useState<Record<number, string>>({})
  const [error, setError] = useState('')
  const [tcmbMsg, setTcmbMsg] = useState('')
  const [pulling, setPulling] = useState(false)

  const load = useCallback(async () => setRates(await fetchRates()), [])
  useEffect(() => {
    let alive = true
    fetchRates().then((r) => { if (alive) setRates(r) })
    return () => { alive = false }
  }, [])

  async function add() {
    if (!from || !to || from === to || !Number(rate)) return
    setError('')
    const { error } = await supabase().from('exchange_rates')
      .upsert({ from_currency: from, to_currency: to, rate: Number(rate), updated_at: new Date().toISOString() }, { onConflict: 'from_currency,to_currency' })
    if (error) return setError(error.message)
    setRate('')
    load()
  }

  async function saveEdit(r: ExchangeRate) {
    const v = Number(edits[r.id])
    if (!v) return
    await supabase().from('exchange_rates').update({ rate: v, updated_at: new Date().toISOString() }).eq('id', r.id)
    setEdits((x) => { const next = { ...x }; delete next[r.id]; return next })
    load()
  }

  /** Fetch today's TCMB bulletin and store every currency → TRY (cross rates are derived through TRY). */
  async function pullTcmb() {
    setPulling(true); setTcmbMsg(''); setError('')
    const b = await fetchTcmb()
    if (!b) { setPulling(false); return setError(t.tcmbFailed) }
    const byCode = (code: string) => list('currency').find((c) => c.code === code)?.id
    const rows = tcmbAsRates(b, byCode).map(({ from_currency, to_currency, rate }) => ({
      from_currency, to_currency, rate: Math.round(rate * 1e6) / 1e6, updated_at: new Date().toISOString(),
    }))
    const { error } = await supabase().from('exchange_rates').upsert(rows, { onConflict: 'from_currency,to_currency' })
    setPulling(false)
    if (error) return setError(error.message)
    setTcmbMsg(`✓ TCMB ${b.date.split('-').reverse().join('.')} · ${rows.length} ${t.tcmbStored}`)
    load()
  }

  async function remove(r: ExchangeRate) {
    if (!confirm(t.confirmDelete)) return
    await supabase().from('exchange_rates').delete().eq('id', r.id)
    load()
  }

  return (
    <div className="space-y-3">
      <div className="card flex flex-wrap items-center justify-between gap-3 p-3">
        <div className="text-sm">
          <div className="font-semibold">{t.tcmbTitle}</div>
          <div className="text-xs" style={{ color: 'var(--muted)' }}>{t.tcmbHint}</div>
        </div>
        <button className="btn btn-primary" disabled={pulling} onClick={pullTcmb}>
          <Landmark size={16} /> {pulling ? t.loading : t.tcmbPull}
        </button>
      </div>
      {tcmbMsg && <p className="text-sm" style={{ color: '#15803D' }}>{tcmbMsg}</p>}
      <p className="text-xs" style={{ color: 'var(--muted)' }}>{t.ratesNote}</p>
      <div className="card flex flex-wrap items-center gap-2 p-3">
        <div className="w-36"><LookupSelect items={list('currency')} value={from} onChange={setFrom} lang={lang} placeholder={t.from} /></div>
        <span>→</span>
        <div className="w-36"><LookupSelect items={list('currency')} value={to} onChange={setTo} lang={lang} placeholder={t.to} /></div>
        <input className="input !w-32" type="number" step="0.0001" placeholder={t.rate} value={rate} onChange={(e) => setRate(e.target.value)} />
        <button className="btn btn-primary" disabled={!from || !to || from === to || !Number(rate)} onClick={add}><Plus size={16} /> {t.add}</button>
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}
      <div className="card overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-left text-xs font-semibold uppercase" style={{ borderColor: 'var(--border)', background: 'var(--page-tint)', color: 'var(--tint-text)' }}>
              <th className="px-3 py-2.5">{t.from} → {t.to}</th>
              <th className="px-3 py-2.5">{t.rate}</th>
              <th className="px-3 py-2.5">{t.updatedAt}</th>
              <th className="w-24 px-3 py-2.5" />
            </tr>
          </thead>
          <tbody>
            {rates.length === 0 && <tr><td colSpan={4} className="px-3 py-8 text-center" style={{ color: 'var(--muted)' }}>{t.noData}</td></tr>}
            {rates.map((r) => (
              <tr key={r.id} className="border-b last:border-0" style={{ borderColor: 'var(--border)' }}>
                <td className="px-3 py-2 font-medium">1 {showName(byId(r.from_currency), lang)} → {showName(byId(r.to_currency), lang)}</td>
                <td className="px-3 py-2">
                  <input className="input !w-32 !py-1" type="number" step="0.0001"
                    value={edits[r.id] ?? String(r.rate)}
                    onChange={(e) => setEdits((x) => ({ ...x, [r.id]: e.target.value }))}
                    onKeyDown={(e) => { if (e.key === 'Enter') saveEdit(r) }} />
                </td>
                <td className="px-3 py-2 text-xs" style={{ color: 'var(--muted)' }}>{new Date(r.updated_at).toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short' })}</td>
                <td className="px-3 py-2">
                  <div className="flex gap-1">
                    {edits[r.id] != null && <button className="rounded p-1.5 hover:bg-gray-100" onClick={() => saveEdit(r)} title={t.save}><Check size={15} color="var(--brand)" /></button>}
                    <button className="rounded p-1.5 hover:bg-gray-100" onClick={() => remove(r)} title={t.delete}><Trash2 size={15} color="#DC2626" /></button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
