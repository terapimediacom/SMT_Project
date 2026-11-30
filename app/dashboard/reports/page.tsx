'use client'

import { useEffect, useMemo, useState } from 'react'
import { PageHeader } from '@/components/ui'
import { useLang } from '@/lib/i18n'
import { showName, useLookups } from '@/lib/lookups'
import { supabase } from '@/lib/supabase/client'
import type { VisitStatus } from '@/lib/types'
import { STATUS_COLORS, visitStart } from '@/lib/visits'

type RVisit = {
  id: number
  patient_id: number
  clinic_id: number | null
  status: VisitStatus
  planned_date: string | null
  confirmed_date: string | null
  completed_date: string | null
  visit_treatments: { treatment_id: number | null }[]
}
type RPatient = { id: number; country_id: number | null; city_id: number | null; source_id: number | null }

async function fetchReport() {
  const sb = supabase()
  const [p, v] = await Promise.all([
    sb.from('patients').select('id, country_id, city_id, source_id'),
    sb.from('visits').select('id, patient_id, clinic_id, status, planned_date, confirmed_date, completed_date, visit_treatments(treatment_id)'),
  ])
  return { patients: (p.data ?? []) as RPatient[], visits: (v.data ?? []) as RVisit[] }
}

type Row = { label: string; value: number; sub?: string }

/** Ranked horizontal bars — one series, one hue; the number is always printed, so colour never carries the data alone. */
function BarList({ title, rows, unit, limit = 12 }: { title: string; rows: Row[]; unit: string; limit?: number }) {
  const { t } = useLang()
  const [all, setAll] = useState(false)
  const sorted = [...rows].sort((a, b) => b.value - a.value)
  const shown = all ? sorted : sorted.slice(0, limit)
  const max = Math.max(1, ...sorted.map((r) => r.value))
  return (
    <div className="card p-4">
      <div className="mb-3 flex items-baseline justify-between">
        <h3 className="text-sm font-semibold">{title}</h3>
        <span className="text-xs" style={{ color: 'var(--muted)' }}>{unit}</span>
      </div>
      {shown.length === 0 && <p className="py-4 text-center text-sm" style={{ color: 'var(--muted)' }}>{t.noData}</p>}
      <div className="space-y-1.5">
        {shown.map((r) => (
          <div key={r.label} className="group grid grid-cols-[minmax(0,10rem)_1fr_3rem] items-center gap-3 text-sm" title={`${r.label}: ${r.value}${r.sub ? ` · ${r.sub}` : ''}`}>
            <span className="truncate" style={{ color: '#374151' }}>{r.label}</span>
            <div className="h-4 rounded-sm" style={{ background: '#F3F4F6' }}>
              <div className="h-4 rounded-r group-hover:opacity-80" style={{ width: `${(r.value / max) * 100}%`, background: 'var(--brand)', minWidth: 2 }} />
            </div>
            <span className="text-right tabular-nums font-medium">{r.value}</span>
          </div>
        ))}
      </div>
      {sorted.length > limit && (
        <button className="mt-3 text-xs font-medium" style={{ color: 'var(--brand)' }} onClick={() => setAll(!all)}>
          {all ? '−' : `+ ${sorted.length - limit}`}
        </button>
      )}
    </div>
  )
}

export default function ReportsPage() {
  const { t, lang } = useLang()
  const { byId, partners } = useLookups()
  const [data, setData] = useState<Awaited<ReturnType<typeof fetchReport>> | null>(null)
  const [year, setYear] = useState<string>('')
  const [includeFuture, setIncludeFuture] = useState(true)

  useEffect(() => {
    let alive = true
    fetchReport().then((d) => { if (alive) setData(d) })
    return () => { alive = false }
  }, [])

  const years = useMemo(() => [...new Set((data?.visits ?? []).map((v) => visitStart(v)?.slice(0, 4)).filter(Boolean) as string[])].sort(), [data])

  const r = useMemo(() => {
    if (!data) return null
    const visits = data.visits
      .filter((v) => v.status !== 'cancelled' && v.status !== 'postponed')
      .filter((v) => includeFuture || v.status === 'done')
      .filter((v) => !year || visitStart(v)?.startsWith(year))
    const patientIds = new Set(visits.map((v) => v.patient_id))
    const patients = data.patients.filter((p) => patientIds.has(p.id))

    const count = <K,>(items: K[], key: (k: K) => string | null) => {
      const m = new Map<string, number>()
      for (const i of items) { const k = key(i) || '—'; m.set(k, (m.get(k) ?? 0) + 1) }
      return m
    }
    const toRows = (m: Map<string, number>): Row[] => [...m.entries()].map(([label, value]) => ({ label, value }))

    // clinic: unique patients (and visits as sub-text)
    const clinicPatients = new Map<string, Set<number>>()
    const clinicVisits = new Map<string, number>()
    for (const v of visits) {
      const k = partners.find((p) => p.id === v.clinic_id)?.company ?? '—'
      if (!clinicPatients.has(k)) clinicPatients.set(k, new Set())
      clinicPatients.get(k)!.add(v.patient_id)
      clinicVisits.set(k, (clinicVisits.get(k) ?? 0) + 1)
    }
    const byClinic: Row[] = [...clinicPatients.entries()].map(([label, s]) => ({ label, value: s.size, sub: `${clinicVisits.get(label)} ${t.visits.toLowerCase()}` }))

    // treatments: number of patients who had / plan each treatment
    const treatPatients = new Map<string, Set<number>>()
    for (const v of visits) for (const vt of v.visit_treatments) {
      const k = showName(byId(vt.treatment_id), lang) || '—'
      if (!treatPatients.has(k)) treatPatients.set(k, new Set())
      treatPatients.get(k)!.add(v.patient_id)
    }

    // month × status
    const months = new Map<string, Record<VisitStatus, number>>()
    for (const v of visits) {
      const m = visitStart(v)?.slice(0, 7) ?? '—'
      const row = months.get(m) ?? { planned: 0, confirmed: 0, done: 0, cancelled: 0, postponed: 0 }
      row[v.status]++
      months.set(m, row)
    }

    return {
      patientCount: patients.length,
      visitCount: visits.length,
      byClinic,
      byCountry: toRows(count(patients, (p) => showName(byId(p.country_id), lang))),
      byCity: toRows(count(patients.filter((p) => p.city_id), (p) => showName(byId(p.city_id), lang))),
      bySource: toRows(count(patients, (p) => showName(byId(p.source_id), lang))),
      byTreatment: [...treatPatients.entries()].map(([label, s]) => ({ label, value: s.size })),
      months: [...months.entries()].sort((a, b) => b[0].localeCompare(a[0])),
    }
  }, [data, year, includeFuture, partners, byId, lang, t])

  const monthMax = Math.max(1, ...(r?.months ?? []).map(([, s]) => s.planned + s.confirmed + s.done))
  const STACK: VisitStatus[] = ['done', 'confirmed', 'planned']

  return (
    <div className="space-y-5">
      <PageHeader title={t.reports}>
        <select className="input !w-32" value={year} onChange={(e) => setYear(e.target.value)}>
          <option value="">{t.all}</option>
          {years.map((y) => <option key={y} value={y}>{y}</option>)}
        </select>
        <label className="flex items-center gap-1.5 text-sm" style={{ color: '#4B5563' }}>
          <input type="checkbox" checked={includeFuture} onChange={(e) => setIncludeFuture(e.target.checked)} />
          {t.includePlanned}
        </label>
      </PageHeader>

      {!r ? <p className="text-sm" style={{ color: 'var(--muted)' }}>{t.loading}</p> : (
        <>
          <div className="grid grid-cols-2 gap-4 sm:max-w-md">
            <div className="card p-4"><div className="text-2xl font-semibold">{r.patientCount}</div><div className="text-sm" style={{ color: '#6B7280' }}>{t.uniquePatients}</div></div>
            <div className="card p-4"><div className="text-2xl font-semibold">{r.visitCount}</div><div className="text-sm" style={{ color: '#6B7280' }}>{t.visits}</div></div>
          </div>

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <BarList title={`${t.clinic}`} rows={r.byClinic} unit={t.uniquePatients} />
            <BarList title={t.source} rows={r.bySource} unit={t.uniquePatients} />
            <BarList title={t.country} rows={r.byCountry} unit={t.uniquePatients} />
            <BarList title={t.city} rows={r.byCity} unit={t.uniquePatients} />
            <BarList title={t.treatments} rows={r.byTreatment} unit={t.uniquePatients} limit={15} />

            {/* visits per month, split by status (same colours as the calendar) */}
            <div className="card p-4">
              <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="text-sm font-semibold">{t.visitsPerMonth}</h3>
                <div className="flex gap-3 text-xs" style={{ color: '#4B5563' }}>
                  {STACK.map((s) => (
                    <span key={s} className="inline-flex items-center gap-1">
                      <span className="h-2.5 w-2.5 rounded-sm" style={{ background: STATUS_COLORS[s].solid }} />{t.statusLabels[s]}
                    </span>
                  ))}
                </div>
              </div>
              <div className="max-h-[28rem] space-y-1.5 overflow-y-auto pr-1">
                {r.months.map(([m, s]) => {
                  const total = s.planned + s.confirmed + s.done
                  return (
                    <div key={m} className="grid grid-cols-[4.5rem_1fr_3rem] items-center gap-3 text-sm"
                      title={STACK.map((k) => `${t.statusLabels[k]}: ${s[k]}`).join(' · ')}>
                      <span className="tabular-nums" style={{ color: '#374151' }}>{m}</span>
                      <div className="flex h-4 gap-[2px]" style={{ width: `${(total / monthMax) * 100}%`, minWidth: 2 }}>
                        {STACK.filter((k) => s[k] > 0).map((k, i, arr) => (
                          <div key={k} className={`h-4 ${i === arr.length - 1 ? 'rounded-r' : ''}`} style={{ flex: s[k], background: STATUS_COLORS[k].solid }} />
                        ))}
                      </div>
                      <span className="text-right tabular-nums font-medium">{total}</span>
                    </div>
                  )
                })}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
