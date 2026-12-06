'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { AlertTriangle, ArrowRight, CalendarClock, HandCoins, UserPlus, Users } from 'lucide-react'
import { MonthlyArrivals, arrivalsByMonth, monthLabel, monthRange } from '@/components/MonthlyArrivals'
import { DonutChart } from '@/components/DonutChart'
import { StatusBadge } from '@/components/VisitForms'
import { PageHeader, fmtDate } from '@/components/ui'
import { useLang } from '@/lib/i18n'
import { showName, useLookups } from '@/lib/lookups'
import { supabase } from '@/lib/supabase/client'
import { type Balance, buildBalances, fetchFinance, today } from '@/lib/finance'
import { CurrencyPicker, fmtMoney, useFx } from '@/lib/fx'
import { TINT } from '@/lib/theme'
import { STATUS_COLORS, visitStart } from '@/lib/visits'

type Period = 'month' | 'year' | 'all'

async function fetchDashboard() {
  const sb = supabase()
  const [fin, patients, expenses] = await Promise.all([
    fetchFinance(),
    sb.from('patients').select('id, country_id, source_id'),
    sb.from('expenses').select('currency_id, paid_total, expense_date'),
  ])
  return {
    ...fin,
    patients: (patients.data ?? []) as { id: number; country_id: number | null; source_id: number | null }[],
    patientCount: patients.data?.length ?? 0,
    expenses: (expenses.data ?? []) as { currency_id: number | null; paid_total: number; expense_date: string }[],
  }
}

function addDays(d: string, n: number) {
  const [y, m, day] = d.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, day + n)).toISOString().slice(0, 10)
}

export default function DashboardPage() {
  const { t, lang } = useLang()
  const { partners, byId } = useLookups()
  const fx = useFx()
  const [data, setData] = useState<Awaited<ReturnType<typeof fetchDashboard>> | null>(null)
  const [period, setPeriod] = useState<Period>('year')
  const [chartYear, setChartYear] = useState('') // '' = all years

  useEffect(() => {
    let alive = true
    fetchDashboard().then((d) => { if (alive) setData(d) })
    return () => { alive = false }
  }, [])

  const now = today()
  const thisMonth = now.slice(0, 7)
  const thisYear = now.slice(0, 4)
  const inPeriod = (date: string | null | undefined) =>
    !!date && (period === 'all' || (period === 'year' ? date.startsWith(thisYear) : date.startsWith(thisMonth)))
  const sym = (fx.target?.extra?.symbol as string) ?? ''
  const money = (n: number | null | undefined) => fmtMoney(n, sym)
  const curSym = (id: number) => (byId(id)?.extra?.symbol as string) ?? ''
  const nat = (xs: [number, number][]) => xs.map(([c, v]) => fmtMoney(v, curSym(c)))

  const balances = useMemo(() => (data ? buildBalances(data.visits, data.payments) : []), [data])

  // ---------- patients ----------
  const people = (() => {
    const visits = (data?.visits ?? []).filter((v) => v.status !== 'cancelled' && v.status !== 'postponed')
    const firstStart = new Map<number, string>()
    for (const v of visits) {
      const s = visitStart(v)
      if (s && (!firstStart.has(v.patient_id) || s < firstStart.get(v.patient_id)!)) firstStart.set(v.patient_id, s)
    }
    const monthPatients = new Set(visits.filter((v) => visitStart(v)?.startsWith(thisMonth)).map((v) => v.patient_id))
    const newThisMonth = [...firstStart.entries()].filter(([, s]) => s.startsWith(thisMonth)).length
    const soon = visits.filter((v) => (v.status === 'planned' || v.status === 'confirmed') && (visitStart(v) ?? '') >= now && (visitStart(v) ?? '') <= addDays(now, 30))
    const treatedYear = new Set(visits.filter((v) => v.status === 'done' && (v.completed_date ?? visitStart(v) ?? '').startsWith(thisYear)).map((v) => v.patient_id))
    return {
      monthPatients: monthPatients.size,
      newThisMonth,
      soonPatients: new Set(soon.map((v) => v.patient_id)).size,
      soonConfirmed: new Set(soon.filter((v) => v.status === 'confirmed').map((v) => v.patient_id)).size,
      treatedYear: treatedYear.size,
    }
  })()

  // ---------- money (converted to the display currency) ----------
  const fin = (() => {
    if (!data) return null
    const missing = new Set<number>()
    const add = (r: { total: number; missing: number[] }) => { r.missing.forEach((m) => missing.add(m)); return r.total }
    // one figure in the display currency + the same figure split by original currency
    const both = <T,>(rows: T[], cur: (r: T) => number | null, amt: (r: T) => number) => ({
      total: add(fx.sum(rows, cur, amt)),
      native: native(rows, cur, amt),
    })
    const openRows = balances.filter((b) => b.remaining > 0.004)
    const receivable = both(openRows, (b) => b.currencyId, (b) => b.remaining)
    const expected = both(balances, (b) => b.currencyId, (b) => b.expected)
    const earned = both(balances.filter((b) => b.status === 'done' && inPeriod(b.month ? b.month + '-01' : null)), (b) => b.currencyId, (b) => b.earned)
    const collected = both(data.payments.filter((p) => inPeriod(p.paid_at)), (p) => p.currency_id, (p) => Number(p.amount))
    const expenses = both(data.expenses.filter((e) => inPeriod(e.expense_date)), (e) => e.currency_id, (e) => Number(e.paid_total))
    const netNative = new Map(collected.native)
    for (const [c, v] of expenses.native) netNative.set(c, (netNative.get(c) ?? 0) - v)
    const open = openRows
    return {
      receivable, expected, earned, collected, expenses,
      net: { total: collected.total - expenses.total, native: [...netNative.entries()].filter(([, v]) => Math.abs(v) > 0.004) },
      openVisits: open.length, openPatients: new Set(open.map((b) => b.patientId)).size,
      missing: [...missing],
    }
  })()

  // ---------- receivables per clinic ----------
  const clinics = (() => {
    const m = new Map<number | null, { rows: Balance[]; byCur: Map<number, number> }>()
    for (const b of balances) {
      if (b.remaining <= 0.004) continue
      const g = m.get(b.clinicId) ?? { rows: [] as Balance[], byCur: new Map<number, number>() }
      g.rows.push(b)
      g.byCur.set(b.currencyId, (g.byCur.get(b.currencyId) ?? 0) + b.remaining)
      m.set(b.clinicId, g)
    }
    return [...m.entries()].map(([clinicId, g]) => ({
      clinicId,
      name: partners.find((p) => p.id === clinicId)?.company ?? '—',
      total: fx.sum(g.rows, (b) => b.currencyId, (b) => b.remaining).total,
      byCur: [...g.byCur.entries()],
      patients: new Set(g.rows.map((b) => b.patientId)).size,
      oldest: g.rows.map((b) => b.month).filter(Boolean).sort()[0] as string | undefined,
    })).sort((a, b) => b.total - a.total)
  })()
  const clinicMax = Math.max(1, ...clinics.map((c) => c.total))

  const upcoming = (data?.visits ?? [])
    .filter((v) => (v.status === 'planned' || v.status === 'confirmed') && (visitStart(v) ?? '') >= now && (visitStart(v) ?? '') <= addDays(now, 14))
    .sort((a, b) => visitStart(a)!.localeCompare(visitStart(b)!))

  // ---------- the chosen year (or all years): months, summary, pies ----------
  // a year → its 12 months; all years → last 12 months + next 6
  const months = chartYear ? monthRange(`${chartYear}-01`, 12) : monthRange(monthsAgo(thisMonth, 11), 18)
  const chartYears = [...new Set((data?.visits ?? []).map((v) => visitStart(v)?.slice(0, 4)).filter(Boolean) as string[])].sort()
  const year = (() => {
    const vs = (data?.visits ?? []).filter((v) => v.status !== 'cancelled' && v.status !== 'postponed' && (!chartYear || visitStart(v)?.startsWith(chartYear)))
    const firstEver = new Map<number, string>()
    for (const v of data?.visits ?? []) {
      if (v.status === 'cancelled' || v.status === 'postponed') continue
      const st = visitStart(v)
      if (st && (!firstEver.has(v.patient_id) || st < firstEver.get(v.patient_id)!)) firstEver.set(v.patient_id, st)
    }
    const patients = new Set(vs.map((v) => v.patient_id))
    const per = arrivalsByMonth(vs)
    const busiest = months.map((m) => ({ m, n: per.get(m)?.all.size ?? 0 })).sort((a, b) => b.n - a.n)[0]
    const activeMonths = months.filter((m) => (per.get(m)?.all.size ?? 0) > 0).length
    const statusPatients = (st: string) => new Set(vs.filter((v) => v.status === st).map((v) => v.patient_id)).size
    // pies: all years → every patient in the database; a year → patients with a visit in that year
    const scope = chartYear
      ? [...new Map(vs.filter((v) => v.patient).map((v) => [v.patient_id, v.patient!])).values()]
      : data?.patients ?? []
    const countBy = (key: (p: (typeof scope)[number]) => number | null | undefined) => {
      const m = new Map<string, number>()
      for (const p of scope) { const k = showName(byId(key(p)), lang) || t.unknown; m.set(k, (m.get(k) ?? 0) + 1) }
      return [...m.entries()].map(([label, value]) => ({ label, value }))
    }
    const treatments = new Map<string, number>()
    for (const v of vs) for (const r of v.visit_treatments) {
      const k = showName(byId(r.treatment_id), lang) || t.unknown
      treatments.set(k, (treatments.get(k) ?? 0) + 1)
    }
    return {
      patients: patients.size,
      newPatients: chartYear ? [...patients].filter((id) => firstEver.get(id)?.startsWith(chartYear)).length : firstEver.size,
      scopeSize: scope.length,
      visits: vs.length,
      busiest,
      avg: activeMonths ? Math.round((patients.size / activeMonths) * 10) / 10 : 0,
      done: statusPatients('done'), confirmed: statusPatients('confirmed'), planned: statusPatients('planned'),
      countries: countBy((p) => p.country_id),
      sources: countBy((p) => p.source_id),
      treatments: [...treatments.entries()].map(([label, value]) => ({ label, value })),
    }
  })()

  const periodLabel: Record<Period, string> = { month: t.thisMonth, year: t.thisYear, all: t.allTime }
  const loading = !data || !fx.ready

  return (
    <div className="space-y-3">
      <PageHeader title={t.dashboard}>
        <span className="text-xs" style={{ color: 'var(--muted)' }}>
          {fx.tcmbDate ? `${t.tcmbRates} · ${fmtDate(fx.tcmbDate)}` : ''}
        </span>
        <CurrencyPicker fx={fx} />
      </PageHeader>

      {/* ---------------- patients ---------------- */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi icon={<Users size={18} />} tint={TINT.patients} label={t.totalPatients} value={data?.patientCount} href="/dashboard/patients" />
        <Kpi icon={<UserPlus size={18} />} tint={TINT.dashboard} label={t.patientsThisMonth} value={data ? people.monthPatients : undefined}
          sub={data ? `${monthLabel(thisMonth, lang)} · ${people.newThisMonth} ${t.newPatientsShort}` : undefined} href="/dashboard/calendar" />
        <Kpi icon={<CalendarClock size={18} />} tint={TINT.calendar} label={t.arrivingNext30} value={data ? people.soonPatients : undefined}
          sub={data ? `${people.soonConfirmed} ${t.statusLabels.confirmed.toLowerCase()} · ${people.soonPatients - people.soonConfirmed} ${t.statusLabels.planned.toLowerCase()}` : undefined} href="/dashboard/calendar" />
        <Kpi icon={<HandCoins size={18} />} tint={TINT.commissions} label={`${t.treatedPatients} · ${thisYear}`} value={data ? people.treatedYear : undefined} href="/dashboard/reports" />
      </div>

      {/* ---------------- money ---------------- */}
      <section className="card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3" style={{ background: 'var(--page-tint)', borderBottom: '1px solid var(--border)' }}>
          <h2 className="text-sm font-semibold">{t.commission} · {fx.target?.code}</h2>
          <div className="flex items-center gap-1 rounded-lg bg-white p-1" style={{ border: '1px solid var(--border)' }}>
            {(['month', 'year', 'all'] as Period[]).map((p) => (
              <button key={p} onClick={() => setPeriod(p)} className="rounded-md px-2.5 py-1 text-xs font-semibold"
                style={{ background: period === p ? 'var(--brand)' : 'transparent', color: period === p ? '#fff' : '#6B7280' }}>
                {periodLabel[p]}
              </button>
            ))}
          </div>
        </div>
        {loading || !fin ? <p className="p-6 text-sm" style={{ color: 'var(--muted)' }}>{t.loading}</p> : (
          <div className="grid gap-0 lg:grid-cols-[minmax(0,1.1fr)_2fr]">
            {/* the number that matters most: what clinics still owe */}
            <Link href="/dashboard/commissions" className="flex flex-col justify-between gap-3 p-5 hover:bg-[#fff8f3]" style={{ background: '#FFF7ED', borderRight: '1px solid var(--border)' }}>
              <div>
                <div className="text-xs font-semibold uppercase tracking-wide" style={{ color: '#C2410C' }}>{t.toBeCollectedFromClinics}</div>
                <div className="mt-1 text-3xl font-bold tabular-nums" style={{ color: '#C2410C' }}>{money(fin.receivable.total)}</div>
                <div className="mt-2 space-y-0.5">
                  {fin.receivable.native.map(([c, v]) => (
                    <div key={c} className="flex items-baseline justify-between gap-4 text-sm tabular-nums" style={{ color: '#9A3412' }}>
                      <span className="text-xs font-semibold">{byId(c)?.code}</span>
                      <span className="font-semibold">{fmtMoney(v, curSym(c))}</span>
                    </div>
                  ))}
                </div>
                <div className="mt-1 text-xs" style={{ color: '#9A3412' }}>{fin.openPatients} {t.patients.toLowerCase()} · {fin.openVisits} {t.visits.toLowerCase()} · {t.allTime.toLowerCase()}</div>
              </div>
              <span className="inline-flex items-center gap-1 text-xs font-semibold" style={{ color: '#C2410C' }}>{t.commissions} <ArrowRight size={13} /></span>
            </Link>
            <div className="grid grid-cols-2 sm:grid-cols-3">
              <Money label={`${t.earned} · ${periodLabel[period]}`} value={money(fin.earned.total)} native={nat(fin.earned.native)} />
              <Money label={`${t.collected} · ${periodLabel[period]}`} value={money(fin.collected.total)} native={nat(fin.collected.native)} color="#15803D" />
              <Money label={t.expectedPipeline} value={money(fin.expected.total)} native={nat(fin.expected.native)} color="#6B7280" hint={t.expectedHint} />
              <Money label={`${t.expensesPaid} · ${periodLabel[period]}`} value={money(fin.expenses.total)} native={nat(fin.expenses.native)} color="#B91C1C" />
              <Money label={`${t.netShort} · ${periodLabel[period]}`} value={money(fin.net.total)} native={nat(fin.net.native)} color="var(--brand)" strong />
            </div>
          </div>
        )}
        {fin && fin.missing.length > 0 && (
          <p className="flex items-center gap-1.5 px-4 py-2 text-xs" style={{ color: '#B45309', borderTop: '1px solid var(--border)' }}>
            <AlertTriangle size={13} /> {t.noRateFor}: {fin.missing.map((id) => showName(byId(id), lang)).join(', ')}
          </p>
        )}
      </section>

      {/* ---------------- clinics that owe us ---------------- */}
      <section className="card overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3" style={{ background: TINT.commissions, borderBottom: '1px solid var(--border)' }}>
          <h2 className="text-sm font-semibold">{t.receivablesByClinic}</h2>
          <Link href="/dashboard/commissions" className="text-xs font-semibold" style={{ color: 'var(--brand)' }}>{t.recordPayment} →</Link>
        </div>
        {loading ? <p className="p-6 text-sm" style={{ color: 'var(--muted)' }}>{t.loading}</p> : clinics.length === 0 ? (
          <p className="p-6 text-center text-sm" style={{ color: 'var(--muted)' }}>{t.nothingOwed}</p>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs" style={{ color: 'var(--tint-text)', borderBottom: '1px solid var(--border)' }}>
                <th className="px-4 py-2 font-semibold">{t.clinic}</th>
                <th className="px-3 py-2 text-right font-semibold">{t.patients}</th>
                <th className="hidden px-3 py-2 font-semibold md:table-cell">{t.oldestUnpaid}</th>
                <th className="hidden px-3 py-2 font-semibold sm:table-cell">{t.byCurrency}</th>
                <th className="w-[38%] px-4 py-2 font-semibold">{t.toBeCollected} · {fx.target?.code}</th>
              </tr>
            </thead>
            <tbody>
              {clinics.map((c) => (
                <tr key={String(c.clinicId)} style={{ borderBottom: '1px solid #E5E7EB' }}>
                  <td className="px-4 py-2.5 font-medium">{c.name}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{c.patients}</td>
                  <td className="hidden px-3 py-2.5 md:table-cell" style={{ color: '#6B7280' }}>{c.oldest ? monthLabel(c.oldest, lang) : '—'}</td>
                  <td className="hidden px-3 py-2.5 text-xs sm:table-cell" style={{ color: '#6B7280' }}>
                    {c.byCur.map(([cur, v]) => fmtMoney(v, curSym(cur))).join(' · ')}
                  </td>
                  <td className="px-4 py-2.5">
                    <div className="flex items-center gap-3">
                      <div className="h-2.5 flex-1 rounded-full" style={{ background: '#F3F4F6' }}>
                        <div className="h-2.5 rounded-full" style={{ width: `${(c.total / clinicMax) * 100}%`, minWidth: 3, background: '#F97316' }} />
                      </div>
                      <span className="w-24 text-right font-semibold tabular-nums" style={{ color: '#C2410C' }}>{money(c.total)}</span>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {/* ---------------- patients per month (full width) + summary of the chosen year ---------------- */}
      <section className="card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3" style={{ background: TINT.dashboard, borderBottom: '1px solid var(--border)' }}>
          <h2 className="text-sm font-semibold">{t.patientsPerMonth}</h2>
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1 rounded-lg bg-white p-1" style={{ border: '1px solid var(--border)' }}>
              {['', ...chartYears].map((y) => (
                <button key={y || 'all'} onClick={() => setChartYear(y)} className="rounded-md px-2.5 py-1 text-xs font-semibold tabular-nums"
                  style={{ background: chartYear === y ? 'var(--brand)' : 'transparent', color: chartYear === y ? '#fff' : '#6B7280' }}>
                  {y || t.allTime}
                </button>
              ))}
            </div>
            <Link href="/dashboard/reports" className="text-xs font-semibold" style={{ color: 'var(--brand)' }}>{t.reports} →</Link>
          </div>
        </div>
        {!data ? <p className="p-6 text-sm" style={{ color: 'var(--muted)' }}>{t.loading}</p> : (
          <div className="grid lg:grid-cols-[minmax(0,1fr)_15rem]">
            <div className="p-4"><MonthlyArrivals visits={data.visits} months={months} current={thisMonth} /></div>
            <dl className="grid grid-cols-2 content-start gap-x-4 gap-y-3 p-4 text-sm lg:grid-cols-1" style={{ background: '#FAFAFC', borderLeft: '1px solid var(--border)' }}>
              <Stat label={`${t.uniquePatients} · ${chartYear || t.allTime}`} value={chartYear ? year.patients : data.patientCount} strong />
              {chartYear && <Stat label={t.newPatientsCol} value={year.newPatients} />}
              <Stat label={t.visits} value={year.visits} />
              <Stat label={t.avgPerMonth} value={year.avg} />
              <Stat label={t.busiestMonth} value={year.busiest?.n ? `${monthLabel(year.busiest.m, lang)} · ${year.busiest.n}` : '—'} />
              <div className="col-span-2 lg:col-span-1">
                <dt className="text-xs" style={{ color: '#6B7280' }}>{t.patients} · {t.status.toLowerCase()}</dt>
                <dd className="mt-1 space-y-0.5 text-xs">
                  {(['done', 'confirmed', 'planned'] as const).map((st) => (
                    <div key={st} className="flex items-center gap-2">
                      <span className="h-2 w-2 rounded-full" style={{ background: STATUS_COLORS[st].solid }} />
                      <span className="flex-1">{t.statusLabels[st]}</span>
                      <span className="font-semibold tabular-nums">{year[st]}</span>
                    </div>
                  ))}
                </dd>
              </div>
            </dl>
          </div>
        )}
      </section>

      {/* ---------------- three pies: country · source · treatment ---------------- */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
        {([
          { title: t.patientsByCountry, tint: TINT.partners, data: year.countries, center: t.patients.toLowerCase() },
          { title: t.patientsBySource, tint: TINT.reports, data: year.sources, center: t.patients.toLowerCase() },
          { title: t.treatmentsDone, tint: TINT.commissions, data: year.treatments, center: t.treatments.toLowerCase() },
        ]).map((p) => (
          <section key={p.title} className="card overflow-hidden">
            <div className="px-4 py-3" style={{ background: p.tint, borderBottom: '1px solid var(--border)' }}>
              <div className="text-sm font-semibold">{p.title}</div>
              <div className="text-xs" style={{ color: '#6B7280' }}>{chartYear ? `${chartYear} · ${year.scopeSize} / ${data?.patientCount ?? ''} ${t.patients.toLowerCase()}` : `${t.allTime} · ${data?.patientCount ?? ''} ${t.patients.toLowerCase()}`}</div>
            </div>
            <div className="p-4">
              {data ? <DonutChart data={p.data} otherLabel={t.other} centerLabel={p.center} max={5} /> : <p className="text-sm" style={{ color: 'var(--muted)' }}>{t.loading}</p>}
            </div>
          </section>
        ))}
      </div>

      {/* ---------------- next 14 days ---------------- */}
      <div>
        <section className="card overflow-hidden">
          <div className="px-4 py-3 text-sm font-semibold" style={{ background: TINT.calendar, borderBottom: '1px solid var(--border)' }}>{t.upcomingVisits}</div>
          {data && upcoming.length === 0 && <p className="px-4 py-6 text-center text-sm" style={{ color: 'var(--muted)' }}>{t.noData}</p>}
          {upcoming.map((v) => (
            <Link key={v.id} href={`/dashboard/patients/${v.patient_id}?tab=visits`} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm hover:bg-[var(--row-hover)]" style={{ borderBottom: '1px solid #E5E7EB' }}>
              <div className="min-w-0">
                <div className="truncate font-medium">{v.patient?.full_name}</div>
                <div className="truncate text-xs" style={{ color: 'var(--muted)' }}>
                  {showName(byId(v.stage_id), lang)} · {partners.find((p) => p.id === v.clinic_id)?.company}
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-3">
                <span className="whitespace-nowrap tabular-nums">{fmtDate(visitStart(v))}</span>
                <StatusBadge status={v.status} />
              </div>
            </Link>
          ))}
        </section>
      </div>
    </div>
  )
}

function monthsAgo(ym: string, n: number) {
  const [y, m] = ym.split('-').map(Number)
  const d = new Date(Date.UTC(y, m - 1 - n, 1))
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`
}

function Stat({ label, value, strong }: { label: string; value: number | string; strong?: boolean }) {
  return (
    <div>
      <dt className="text-xs" style={{ color: '#6B7280' }}>{label}</dt>
      <dd className={`tabular-nums ${strong ? 'text-2xl font-bold' : 'text-base font-semibold'}`}>{value}</dd>
    </div>
  )
}

function Kpi({ icon, tint, label, value, sub, href }: { icon: React.ReactNode; tint: string; label: string; value?: number; sub?: string; href: string }) {
  return (
    <Link href={href} className="card flex items-start gap-3 p-4 hover:shadow-sm">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl" style={{ background: tint, color: '#374151' }}>{icon}</span>
      <div className="min-w-0">
        <div className="text-2xl font-bold tabular-nums">{value ?? '…'}</div>
        <div className="truncate text-xs font-medium" style={{ color: '#6B7280' }}>{label}</div>
        {sub && <div className="mt-0.5 truncate text-xs" style={{ color: 'var(--muted)' }}>{sub}</div>}
      </div>
    </Link>
  )
}

function Money({ label, value, native, color, strong, hint }: { label: string; value: string; native?: string[]; color?: string; strong?: boolean; hint?: string }) {
  return (
    <div className="p-4" style={{ borderBottom: '1px solid #F3F4F6', borderRight: '1px solid #F3F4F6' }} title={hint}>
      <div className="text-xs" style={{ color: '#6B7280' }}>{label}</div>
      <div className={`mt-1 tabular-nums ${strong ? 'text-xl font-bold' : 'text-lg font-semibold'}`} style={{ color }}>{value}</div>
      {native && native.length > 0 && (
        <div className="mt-1 space-y-0.5 text-xs tabular-nums" style={{ color: '#6B7280' }}>
          {native.map((n) => <div key={n}>{n}</div>)}
        </div>
      )}
    </div>
  )
}

/** Sum per original currency → [[currencyId, total], …], largest first. */
function native<T>(rows: T[], cur: (r: T) => number | null, amt: (r: T) => number): [number, number][] {
  const m = new Map<number, number>()
  for (const r of rows) {
    const c = cur(r)
    const a = amt(r)
    if (c == null || !a) continue
    m.set(c, (m.get(c) ?? 0) + a)
  }
  return [...m.entries()].filter(([, v]) => Math.abs(v) > 0.004).sort((a, b) => b[1] - a[1])
}
