'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { Building2, CalendarDays, Landmark, Users } from 'lucide-react'
import { FinanceCards } from '@/components/FinanceCards'
import { fetchRates, fetchTcmb, findRate, tcmbAsRates } from '@/components/ExchangeRates'
import { StatusBadge } from '@/components/VisitForms'
import { PageHeader, fmtDate } from '@/components/ui'
import { useLang } from '@/lib/i18n'
import { showName, useLookups } from '@/lib/lookups'
import { supabase } from '@/lib/supabase/client'
import { buildBalances, fetchFinance, groupBalances, today } from '@/lib/finance'
import type { ExchangeRate } from '@/lib/types'
import { money, visitStart } from '@/lib/visits'

async function fetchDashboard() {
  const sb = supabase()
  const [fin, patients, expenses, rates, tcmb] = await Promise.all([
    fetchFinance(),
    sb.from('patients').select('id', { count: 'exact', head: true }),
    sb.from('expenses').select('currency_id, paid_total'),
    fetchRates(),
    fetchTcmb(),
  ])
  return {
    ...fin,
    patientCount: patients.count ?? 0,
    expenses: (expenses.data ?? []) as { currency_id: number | null; paid_total: number }[],
    rates,
    tcmb,
  }
}

function addDays(d: string, n: number) {
  const [y, m, day] = d.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, day + n)).toISOString().slice(0, 10)
}

export default function DashboardPage() {
  const { t, lang } = useLang()
  const { partners, clinics, byId, list } = useLookups()
  const [data, setData] = useState<Awaited<ReturnType<typeof fetchDashboard>> | null>(null)
  const [target, setTarget] = useState<number | null>(null)

  useEffect(() => {
    let alive = true
    fetchDashboard().then((d) => { if (alive) setData(d) })
    return () => { alive = false }
  }, [])

  const balances = useMemo(() => (data ? buildBalances(data.visits, data.payments) : []), [data])
  const expensesPaid = useMemo(() => {
    const m = new Map<number, number>()
    for (const e of data?.expenses ?? []) if (e.currency_id != null) m.set(e.currency_id, (m.get(e.currency_id) ?? 0) + Number(e.paid_total))
    return m
  }, [data])

  // "all currencies ≈ in X" — manual rates; currencies without a rate are skipped and listed
  const targetId = target ?? list('currency').find((c) => c.code === 'GBP')?.id ?? null
  const equivalent = useMemo(() => {
    if (!data || targetId == null) return null
    // today's TCMB rates win over stored ones; cross rates (EUR → GBP) go through TRY
    const tryId = list('currency').find((c) => c.code === 'TRY')?.id ?? null
    const byCode = (code: string) => list('currency').find((c) => c.code === code)?.id
    const live: ExchangeRate[] = tcmbAsRates(data.tcmb, byCode)
    const stored: ExchangeRate[] = data.rates
    const totals = { expected: 0, earned: 0, paid: 0, remaining: 0 }
    const missing: number[] = []
    for (const [k, g] of groupBalances(balances, (b) => String(b.currencyId))) {
      const r = findRate(live, Number(k), targetId, tryId) ?? findRate(stored, Number(k), targetId, tryId)
      if (r == null) { missing.push(Number(k)); continue }
      totals.expected += g.expected * r
      totals.earned += g.earned * r
      totals.paid += g.paid * r
      totals.remaining += g.remaining * r
    }
    return { totals, missing }
  }, [data, balances, targetId, list])

  const now = today()
  const upcoming = (data?.visits ?? [])
    .filter((v) => v.status === 'planned' || v.status === 'confirmed')
    .filter((v) => { const s = visitStart(v); return s != null && s >= now && s <= addDays(now, 14) })
    .sort((a, b) => visitStart(a)!.localeCompare(visitStart(b)!))

  const thisMonth = now.slice(0, 7)
  const monthVisits = (data?.visits ?? []).filter((v) => visitStart(v)?.startsWith(thisMonth) && v.status !== 'cancelled' && v.status !== 'postponed')

  const byClinic = [...groupBalances(balances, (b) => `${b.clinicId}:${b.currencyId}`).entries()]
    .filter(([, g]) => g.remaining > 0.004)
    .sort((a, b) => b[1].remaining - a[1].remaining)
    .slice(0, 8)

  const tiles = [
    { label: t.patients, value: data?.patientCount, href: '/dashboard/patients', icon: Users },
    { label: `${t.visits} · ${thisMonth}`, value: data ? monthVisits.length : undefined, href: '/dashboard/calendar', icon: CalendarDays },
    { label: t.partners, value: clinics.length, href: '/dashboard/partners', icon: Building2 },
  ]

  return (
    <div className="space-y-6">
      <PageHeader title={t.dashboard} />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {tiles.map(({ label, value, href, icon: Icon }) => (
          <Link key={href} href={href} className="card flex items-center gap-4 p-5 hover:shadow-sm">
            <div className="rounded-lg p-2.5" style={{ background: '#F0FDFA' }}><Icon size={20} color="var(--brand)" /></div>
            <div>
              <div className="text-2xl font-semibold">{value ?? '…'}</div>
              <div className="text-sm" style={{ color: '#6B7280' }}>{label}</div>
            </div>
          </Link>
        ))}
      </div>

      {!data ? <p className="text-sm" style={{ color: 'var(--muted)' }}>{t.loading}</p> : (
        <>
          {/* TCMB strip (same idea as Bondlio's dashboard) */}
          <section className="card grid gap-3 px-4 py-3 lg:grid-cols-[minmax(11rem,1.1fr)_3fr] lg:items-center">
            <div>
              <a href="https://www.tcmb.gov.tr/kurlar/kurlar_tr.html" target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 text-sm font-semibold hover:underline">
                <Landmark size={16} color="var(--brand)" /> {t.tcmbRates}
              </a>
              <p className="text-xs" style={{ color: '#6B7280' }}>
                {data.tcmb ? `${t.tcmbBuying} · ${fmtDate(data.tcmb.date)}` : t.tcmbFailed}
              </p>
            </div>
            <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {['GBP', 'EUR', 'USD', 'CHF'].map((code) => {
                const rate = data.tcmb?.rates.find((r) => r.currency === code)?.rate
                return (
                  <div key={code} className="flex items-baseline justify-between gap-2 rounded-lg px-2.5 py-1.5" style={{ background: 'var(--bg)' }}>
                    <dt className="text-xs font-semibold" style={{ color: '#4B5563' }}>{code}</dt>
                    <dd className="text-sm font-bold tabular-nums">{rate?.toLocaleString(lang === 'tr' ? 'tr-TR' : 'en-GB', { minimumFractionDigits: 4, maximumFractionDigits: 4 }) ?? '—'}</dd>
                  </div>
                )
              })}
            </dl>
          </section>

          <FinanceCards balances={balances} expensesPaid={expensesPaid} />

          {equivalent && (
            <div className="card flex flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3 text-sm">
              <div className="flex items-center gap-2">
                <span style={{ color: '#6B7280' }}>{t.equivalentIn}</span>
                <select className="input !w-28 !py-1" value={targetId ?? ''} onChange={(e) => setTarget(Number(e.target.value))}>
                  {list('currency').map((c) => <option key={c.id} value={c.id}>{showName(c, lang)}</option>)}
                </select>
              </div>
              <span><span style={{ color: '#9CA3AF' }}>{t.expected}:</span> {money(equivalent.totals.expected, byId(targetId))}</span>
              <span><span style={{ color: '#6B7280' }}>{t.earned}:</span> {money(equivalent.totals.earned, byId(targetId))}</span>
              <span><span style={{ color: '#15803D' }}>{t.collected}:</span> {money(equivalent.totals.paid, byId(targetId))}</span>
              <span className="font-semibold"><span style={{ color: '#C2410C' }}>{t.toBeCollected}:</span> {money(equivalent.totals.remaining, byId(targetId))}</span>
              {equivalent.missing.length > 0 && (
                <span className="text-xs" style={{ color: '#D97706' }}>
                  ⚠ {t.exchangeRates}: {equivalent.missing.map((id) => showName(byId(id), lang)).join(', ')} → {showName(byId(targetId), lang)}
                </span>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <div className="card">
              <div className="border-b px-4 py-3 text-sm font-semibold" style={{ borderColor: 'var(--border)' }}>{t.upcomingVisits}</div>
              {upcoming.length === 0 && <p className="px-4 py-6 text-center text-sm" style={{ color: 'var(--muted)' }}>{t.noData}</p>}
              {upcoming.map((v) => (
                <Link key={v.id} href={`/dashboard/patients/${v.patient_id}?tab=visits`} className="flex items-center justify-between gap-3 border-b px-4 py-2.5 text-sm last:border-0 hover:bg-gray-50" style={{ borderColor: 'var(--border)' }}>
                  <div>
                    <div className="font-medium">{v.patient?.full_name}</div>
                    <div className="text-xs" style={{ color: 'var(--muted)' }}>
                      {showName(byId(v.stage_id), lang)} · {partners.find((p) => p.id === v.clinic_id)?.company}
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="whitespace-nowrap">{fmtDate(visitStart(v))}</span>
                    <StatusBadge status={v.status} />
                  </div>
                </Link>
              ))}
            </div>

            <div className="card">
              <div className="flex items-center justify-between border-b px-4 py-3 text-sm font-semibold" style={{ borderColor: 'var(--border)' }}>
                {t.outstandingByClinic}
                <Link href="/dashboard/commissions" className="text-xs font-medium" style={{ color: 'var(--brand)' }}>{t.commissions} →</Link>
              </div>
              {byClinic.length === 0 && <p className="px-4 py-6 text-center text-sm" style={{ color: 'var(--muted)' }}>{t.noData}</p>}
              {byClinic.map(([k, g]) => {
                const [cid, curId] = k.split(':')
                return (
                  <div key={k} className="flex items-center justify-between border-b px-4 py-2.5 text-sm last:border-0" style={{ borderColor: 'var(--border)' }}>
                    <span>{partners.find((p) => String(p.id) === cid)?.company ?? '—'}</span>
                    <span className="font-semibold" style={{ color: '#C2410C' }}>{money(g.remaining, byId(Number(curId)))}</span>
                  </div>
                )
              })}
            </div>
          </div>
        </>
      )}
    </div>
  )
}
