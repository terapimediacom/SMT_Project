'use client'

import { useEffect, useMemo, useState } from 'react'
import { ArrowDown, ArrowUp } from 'lucide-react'
import { MonthlyArrivals, monthLabel, monthRange } from '@/components/MonthlyArrivals'
import { PageHeader } from '@/components/ui'
import { useLang } from '@/lib/i18n'
import { showName, useLookups } from '@/lib/lookups'
import { fetchFinance, type FinVisit, today } from '@/lib/finance'
import { CurrencyPicker, fmtMoney, useFx } from '@/lib/fx'
import { STATUS_COLORS, visitStart } from '@/lib/visits'

type Dim = 'clinic' | 'source' | 'country' | 'city' | 'category' | 'treatment'
type SortKey = 'name' | 'patients' | 'visits' | 'price' | 'commission'

/** One treatment row of a visit, with its money already converted to the display currency. */
type Line = {
  visit: FinVisit
  month: string
  treatmentId: number | null
  price: number
  earned: number
  expected: number
}

export default function ReportsPage() {
  const { t, lang } = useLang()
  const { byId, partners } = useLookups()
  const fx = useFx()
  const [visits, setVisits] = useState<FinVisit[] | null>(null)
  const [year, setYear] = useState(today().slice(0, 4))
  const [includePlanned, setIncludePlanned] = useState(true)
  const [dim, setDim] = useState<Dim>('clinic')
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: 'patients', desc: true })

  useEffect(() => {
    let alive = true
    fetchFinance().then((d) => { if (alive) setVisits(d.visits) })
    return () => { alive = false }
  }, [])

  const years = useMemo(() => [...new Set((visits ?? []).map((v) => visitStart(v)?.slice(0, 4)).filter(Boolean) as string[])].sort(), [visits])

  // visits in scope
  const scoped = (visits ?? [])
    .filter((v) => v.status !== 'cancelled' && v.status !== 'postponed')
    .filter((v) => includePlanned || v.status === 'done')
    .filter((v) => !year || visitStart(v)?.startsWith(year))

  // first visit ever per patient → "new patient" in that month
  const firstMonth = new Map<number, string>()
  for (const v of visits ?? []) {
    if (v.status === 'cancelled' || v.status === 'postponed') continue
    const m = visitStart(v)?.slice(0, 7)
    if (m && (!firstMonth.has(v.patient_id) || m < firstMonth.get(v.patient_id)!)) firstMonth.set(v.patient_id, m)
  }

  const lines: Line[] = scoped.flatMap((v) => {
    const month = visitStart(v)!.slice(0, 7)
    const rows = v.visit_treatments.length ? v.visit_treatments : [{ treatment_id: null, currency_id: null, offer_price: null, real_price: null, commission_expected: null, commission_real: null }]
    return rows.map((r) => {
      const done = v.status === 'done'
      const conv = (n: number | null) => (n == null ? 0 : fx.convert(Number(n), r.currency_id) ?? 0)
      return {
        visit: v, month, treatmentId: r.treatment_id,
        price: conv(done ? (r.real_price ?? r.offer_price) : r.offer_price),
        earned: done ? conv(r.commission_real ?? r.commission_expected) : 0,
        expected: done ? 0 : conv(r.commission_expected),
      }
    })
  })

  const totals = summarise(lines)
  const sym = (fx.target?.extra?.symbol as string) ?? ''
  const money = (n: number) => fmtMoney(n, sym)

  // ---------- breakdown table ----------
  const keyOf = (l: Line): string => {
    const p = l.visit.patient
    switch (dim) {
      case 'clinic': return partners.find((x) => x.id === l.visit.clinic_id)?.company ?? '—'
      case 'source': return showName(byId(p?.source_id), lang) || '—'
      case 'country': return showName(byId(p?.country_id), lang) || '—'
      case 'city': return showName(byId(p?.city_id), lang) || '—'
      case 'category': return showName(byId(byId(l.treatmentId)?.parent_id), lang) || '—'
      case 'treatment': return showName(byId(l.treatmentId), lang) || '—'
    }
  }
  const groups = new Map<string, Line[]>()
  for (const l of lines) { const k = keyOf(l); groups.set(k, [...(groups.get(k) ?? []), l]) }
  const rows = [...groups.entries()].map(([name, ls]) => ({ name, ...summarise(ls) }))
  rows.sort((a, b) => {
    const va = sort.key === 'commission' ? a.earned + a.expected : a[sort.key]
    const vb = sort.key === 'commission' ? b.earned + b.expected : b[sort.key]
    const c = typeof va === 'string' ? va.localeCompare(vb as string) : (va as number) - (vb as number)
    return sort.desc ? -c : c
  })
  const maxPatients = Math.max(1, ...rows.map((r) => r.patients))

  // ---------- months ----------
  const months = year ? monthRange(`${year}-01`, 12) : monthRange(lastMonths(), 18)
  const monthRows = months.map((m) => {
    const ls = lines.filter((l) => l.month === m)
    const pats = new Set(ls.map((l) => l.visit.patient_id))
    const vs = new Map(ls.map((l) => [l.visit.id, l.visit]))
    const byStatus = (s: string) => [...vs.values()].filter((v) => v.status === s).length
    return {
      m, ...summarise(ls),
      newPatients: [...pats].filter((id) => firstMonth.get(id) === m).length,
      done: byStatus('done'), confirmed: byStatus('confirmed'), planned: byStatus('planned'),
    }
  })

  const dims: { key: Dim; label: string }[] = [
    { key: 'clinic', label: t.clinic }, { key: 'source', label: t.source }, { key: 'country', label: t.country },
    { key: 'city', label: t.city }, { key: 'category', label: t.category }, { key: 'treatment', label: t.treatment },
  ]
  const th = 'px-3 py-2.5 text-xs font-semibold whitespace-nowrap'
  const sortTh = (k: SortKey, label: string, right?: boolean) => (
    <th key={k} className={`${th} cursor-pointer select-none ${right ? 'text-right' : 'text-left'}`}
      onClick={() => setSort((s) => ({ key: k, desc: s.key === k ? !s.desc : k !== 'name' }))}>
      <span className="inline-flex items-center gap-1">{label}{sort.key === k && (sort.desc ? <ArrowDown size={12} /> : <ArrowUp size={12} />)}</span>
    </th>
  )

  return (
    <div className="space-y-3">
      <PageHeader title={t.reports}>
        <select className="input !w-28" value={year} onChange={(e) => setYear(e.target.value)}>
          <option value="">{t.all}</option>
          {years.map((y) => <option key={y} value={y}>{y}</option>)}
        </select>
        <label className="flex items-center gap-1.5 text-sm" style={{ color: '#4B5563' }}>
          <input type="checkbox" checked={includePlanned} onChange={(e) => setIncludePlanned(e.target.checked)} /> {t.includePlanned}
        </label>
        <CurrencyPicker fx={fx} />
      </PageHeader>

      {!visits || !fx.ready ? <p className="text-sm" style={{ color: 'var(--muted)' }}>{t.loading}</p> : (
        <>
          {/* summary */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Tile label={t.uniquePatients} value={String(totals.patients)} />
            <Tile label={t.visits} value={String(totals.visits)} />
            <Tile label={`${t.revenueClinics} · ${fx.target?.code}`} value={money(totals.price)} />
            <Tile label={`${t.commission} · ${fx.target?.code}`} value={money(totals.earned + totals.expected)}
              sub={totals.expected ? `${t.earned} ${money(totals.earned)} · ${t.expected} ${money(totals.expected)}` : undefined} />
          </div>

          {/* patients per month */}
          <section className="card overflow-hidden">
            <div className="px-4 py-3 text-sm font-semibold" style={{ background: 'var(--page-tint)', borderBottom: '1px solid var(--border)' }}>
              {t.patientsPerMonth} {year && `· ${year}`}
            </div>
            <div className="p-4"><MonthlyArrivals visits={scoped} months={months} current={today().slice(0, 7)} /></div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr style={{ color: 'var(--tint-text)', borderTop: '1px solid var(--border)', borderBottom: '1px solid var(--border)' }}>
                    <th className={`${th} text-left`}>{t.monthCol}</th>
                    <th className={`${th} text-right`}>{t.patients}</th>
                    <th className={`${th} text-right`}>{t.newPatientsCol}</th>
                    <th className={`${th} text-right`}>{t.visits}</th>
                    {(['done', 'confirmed', 'planned'] as const).map((s) => (
                      <th key={s} className={`${th} text-right`}>
                        <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full" style={{ background: STATUS_COLORS[s].solid }} />{t.statusLabels[s]}</span>
                      </th>
                    ))}
                    <th className={`${th} text-right`}>{t.revenueClinics}</th>
                    <th className={`${th} text-right`}>{t.commission}</th>
                  </tr>
                </thead>
                <tbody>
                  {monthRows.filter((r) => r.visits > 0).map((r) => (
                    <tr key={r.m} style={{ borderBottom: '1px solid #E5E7EB' }}>
                      <td className="px-3 py-2 font-medium">{monthLabel(r.m, lang)}</td>
                      <td className="px-3 py-2 text-right font-semibold tabular-nums">{r.patients}</td>
                      <td className="px-3 py-2 text-right tabular-nums" style={{ color: '#6B7280' }}>{r.newPatients || ''}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{r.visits}</td>
                      <td className="px-3 py-2 text-right tabular-nums" style={{ color: '#6B7280' }}>{r.done || ''}</td>
                      <td className="px-3 py-2 text-right tabular-nums" style={{ color: '#6B7280' }}>{r.confirmed || ''}</td>
                      <td className="px-3 py-2 text-right tabular-nums" style={{ color: '#6B7280' }}>{r.planned || ''}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{money(r.price)}</td>
                      <td className="px-3 py-2 text-right font-semibold tabular-nums" style={{ color: 'var(--brand)' }}>{money(r.earned + r.expected)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* breakdown */}
          <section className="card overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3" style={{ background: 'var(--page-tint)', borderBottom: '1px solid var(--border)' }}>
              <h2 className="text-sm font-semibold">{t.breakdown}</h2>
              <div className="flex flex-wrap gap-1 rounded-lg bg-white p-1" style={{ border: '1px solid var(--border)' }}>
                {dims.map((d) => (
                  <button key={d.key} onClick={() => setDim(d.key)} className="rounded-md px-2.5 py-1 text-xs font-semibold"
                    style={{ background: dim === d.key ? 'var(--brand)' : 'transparent', color: dim === d.key ? '#fff' : '#6B7280' }}>
                    {d.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr style={{ color: 'var(--tint-text)', borderBottom: '1px solid var(--border)' }}>
                    <th className={`${th} w-10 text-left`}>#</th>
                    {sortTh('name', dims.find((d) => d.key === dim)!.label)}
                    {sortTh('patients', t.uniquePatients, true)}
                    <th className={`${th} hidden w-[22%] md:table-cell`} />
                    {sortTh('visits', t.visits, true)}
                    {sortTh('price', `${t.revenueClinics} · ${fx.target?.code}`, true)}
                    {sortTh('commission', `${t.commission} · ${fx.target?.code}`, true)}
                  </tr>
                </thead>
                <tbody>
                  {rows.length === 0 && <tr><td colSpan={7} className="px-3 py-8 text-center" style={{ color: 'var(--muted)' }}>{t.noData}</td></tr>}
                  {rows.map((r, i) => (
                    <tr key={r.name} style={{ borderBottom: '1px solid #E5E7EB' }}>
                      <td className="px-3 py-2.5 tabular-nums" style={{ color: 'var(--muted)' }}>{i + 1}</td>
                      <td className="px-3 py-2.5 font-medium">{r.name}</td>
                      <td className="px-3 py-2.5 text-right font-semibold tabular-nums">{r.patients}</td>
                      <td className="hidden px-3 py-2.5 md:table-cell">
                        <div className="flex items-center gap-2">
                          <div className="h-2 flex-1 rounded-full" style={{ background: '#F3F4F6' }}>
                            <div className="h-2 rounded-full" style={{ width: `${(r.patients / maxPatients) * 100}%`, minWidth: 2, background: 'var(--brand)' }} />
                          </div>
                          <span className="w-10 text-right text-xs tabular-nums" style={{ color: '#6B7280' }}>{Math.round((r.patients / Math.max(1, totals.patients)) * 100)}%</span>
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{r.visits}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{money(r.price)}</td>
                      <td className="px-3 py-2.5 text-right font-semibold tabular-nums" style={{ color: 'var(--brand)' }}>{money(r.earned + r.expected)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {(dim === 'treatment' || dim === 'category') && (
              <p className="px-4 py-2 text-xs" style={{ color: 'var(--muted)' }}>{t.treatmentShareNote}</p>
            )}
          </section>
        </>
      )}
    </div>
  )
}

function summarise(ls: Line[]) {
  return {
    patients: new Set(ls.map((l) => l.visit.patient_id)).size,
    visits: new Set(ls.map((l) => l.visit.id)).size,
    price: ls.reduce((s, l) => s + l.price, 0),
    earned: ls.reduce((s, l) => s + l.earned, 0),
    expected: ls.reduce((s, l) => s + l.expected, 0),
  }
}

/** first month of a "last 12 + next 6" window */
function lastMonths() {
  const d = new Date()
  d.setUTCDate(1)
  d.setUTCMonth(d.getUTCMonth() - 11)
  return d.toISOString().slice(0, 7)
}

function Tile({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="card p-4">
      <div className="text-xs font-medium" style={{ color: '#6B7280' }}>{label}</div>
      <div className="mt-1 text-2xl font-bold tabular-nums">{value}</div>
      {sub && <div className="mt-0.5 text-xs" style={{ color: 'var(--muted)' }}>{sub}</div>}
    </div>
  )
}
