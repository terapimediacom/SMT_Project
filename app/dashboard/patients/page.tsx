'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import type { ColumnDef } from '@tanstack/react-table'
import { AlertCircle, CalendarPlus, Pencil, Plus, Trash2 } from 'lucide-react'
import { DataTable } from '@/components/DataTable'
import { PatientForm } from '@/components/PatientForm'
import { IdCell, LookupSelect, PageHeader, Stars, ageFrom } from '@/components/ui'
import { useLang } from '@/lib/i18n'
import { showName, useLookups } from '@/lib/lookups'
import { supabase } from '@/lib/supabase/client'
import type { Patient, Visit } from '@/lib/types'
import { STATUS_COLORS, visitStart } from '@/lib/visits'
import { fmtDate } from '@/components/ui'
import { buildBalances, fetchFinance } from '@/lib/finance'

/** Commission state per patient: earned-but-unpaid wins, then planned, then fully paid. */
type CommState = 'earned' | 'planned' | 'paid'
const COMM_DOT: Record<CommState, { color: string; rank: number }> = {
  earned: { color: '#F97316', rank: 3 },
  planned: { color: '#DC2626', rank: 2 },
  paid: { color: '#16A34A', rank: 1 },
}

async function fetchCommStates() {
  const f = await fetchFinance()
  const m = new Map<number, CommState>()
  for (const b of buildBalances(f.visits, f.payments)) {
    const s: CommState | null = b.remaining > 0.004 ? 'earned' : b.expected > 0 ? 'planned' : b.paid > 0 ? 'paid' : null
    const cur = m.get(b.patientId)
    if (s && (!cur || COMM_DOT[s].rank > COMM_DOT[cur].rank)) m.set(b.patientId, s)
  }
  return m
}

type VisitLite = Pick<Visit, 'id' | 'status' | 'planned_date' | 'confirmed_date' | 'completed_date' | 'stage_id' | 'clinic_id'> & {
  visit_treatments: { treatment_id: number | null }[]
}
type PatientRow = Patient & { visits: VisitLite[] }

/** Earliest planned/confirmed visit (the one coming up next). */
function nextVisit(p: PatientRow): VisitLite | undefined {
  return p.visits
    .filter((v) => v.status === 'planned' || v.status === 'confirmed')
    .sort((a, b) => (visitStart(a) ?? '9999').localeCompare(visitStart(b) ?? '9999'))[0]
}

function treatmentIds(p: PatientRow): number[] {
  return [...new Set(p.visits.flatMap((v) => v.visit_treatments.map((t) => t.treatment_id)).filter((x): x is number => x != null))]
}

async function fetchPatients() {
  const { data } = await supabase()
    .from('patients')
    .select('*, visits(id, status, planned_date, confirmed_date, completed_date, stage_id, clinic_id, visit_treatments(treatment_id))')
    .order('id', { ascending: false })
  return (data ?? []) as PatientRow[]
}

export default function PatientsPage() {
  const { t, lang } = useLang()
  const { list, byId, partners, clinics, profiles } = useLookups()
  const router = useRouter()
  const [rows, setRows] = useState<PatientRow[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [country, setCountry] = useState<number | null>(null)
  const [source, setSource] = useState<number | null>(null)
  const [clinic, setClinic] = useState<number | null>(null)
  const [editing, setEditing] = useState<PatientRow | 'new' | null>(null)
  const [comm, setComm] = useState<Map<number, CommState>>(new Map())

  const apply = useCallback((d: PatientRow[]) => { setRows(d); setLoading(false) }, [])
  const load = useCallback(async () => apply(await fetchPatients()), [apply])

  useEffect(() => {
    let alive = true
    fetchPatients().then((d) => { if (alive) apply(d) })
    fetchCommStates().then((m) => { if (alive) setComm(m) })
    return () => { alive = false }
  }, [apply])

  const data = useMemo(() => rows.filter((r) =>
    (country == null || r.country_id === country)
    && (source == null || r.source_id === source)
    && (clinic == null || r.first_clinic_id === clinic || r.visits.some((v) => v.clinic_id === clinic))), [rows, country, source, clinic])

  const partnerName = useCallback((id: number | null) => partners.find((p) => p.id === id)?.company ?? '', [partners])
  const profileName = useCallback((id: string | null) => profiles.find((p) => p.id === id)?.full_name ?? '', [profiles])

  async function remove(p: PatientRow) {
    if (!confirm(`${t.confirmDelete}\n\n${p.full_name}`)) return
    const { error } = await supabase().from('patients').delete().eq('id', p.id)
    if (error) return alert(error.message)
    load()
  }

  const columns = useMemo<ColumnDef<PatientRow, unknown>[]>(() => [
    { accessorKey: 'id', header: 'ID', cell: ({ row }) => <IdCell id={row.original.id} createdAt={row.original.created_at} /> },
    {
      id: 'comm', header: t.commissionDot,
      accessorFn: (r) => { const s = comm.get(r.id); return s ? COMM_DOT[s].rank : 0 },
      cell: ({ row }) => {
        const s = comm.get(row.original.id)
        if (!s) return null
        const label = s === 'earned' ? t.dotEarned : s === 'planned' ? t.dotPlanned : t.dotPaid
        return <span title={label} aria-label={label} className="ml-2 inline-block h-2.5 w-2.5 rounded-full" style={{ background: COMM_DOT[s].color }} />
      },
    },
    {
      id: 'name', header: t.fullName,
      accessorFn: (r) => `${r.full_name} ${r.phone ?? ''} ${r.email ?? ''}`,
      sortingFn: (a, b) => a.original.full_name.localeCompare(b.original.full_name),
      cell: ({ row }) => {
        const r = row.original
        return (
          <div>
            <p className="flex items-center gap-1 font-medium">
              <Link href={`/dashboard/patients/${r.id}`} className="hover:underline" style={{ color: 'var(--brand)' }} onClick={(e) => e.stopPropagation()}>
                {r.full_name}
              </Link>
              {r.blacklist && <AlertCircle size={14} color="#DC2626" />}
            </p>
            {r.phone && <p className="text-xs" style={{ color: '#6B7280' }}>{r.phone}</p>}
            {r.email && <p className="text-xs" style={{ color: 'var(--muted)' }}>{r.email}</p>}
          </div>
        )
      },
    },
    {
      id: 'country', header: t.country,
      accessorFn: (r) => `${showName(byId(r.country_id), lang)} ${showName(byId(r.city_id), lang)}`,
      cell: ({ row }) => {
        const r = row.original
        const age = ageFrom(r.birth_date)
        return (
          <div>
            <p>{showName(byId(r.country_id), lang)}</p>
            <p className="text-xs" style={{ color: 'var(--muted)' }}>
              {[showName(byId(r.city_id), lang), age != null ? `${age} ${t.yo}` : ''].filter(Boolean).join(' · ')}
            </p>
          </div>
        )
      },
    },
    { id: 'source', header: t.source, accessorFn: (r) => showName(byId(r.source_id), lang) },
    {
      id: 'clinic', header: t.clinic,
      accessorFn: (r) => [...new Set([r.first_clinic_id, ...r.visits.map((v) => v.clinic_id)])].map(partnerName).join(' '),
      cell: ({ row }) => {
        const ids = [...new Set([row.original.first_clinic_id, ...row.original.visits.map((v) => v.clinic_id)].filter((x): x is number => x != null))]
        return <div className="text-sm">{ids.map((id) => <p key={id}>{partnerName(id)}</p>)}</div>
      },
    },
    {
      id: 'treatments', header: t.treatments, enableSorting: false,
      accessorFn: (r) => treatmentIds(r).map((id) => showName(byId(id), lang)).join(' '),
      cell: ({ row }) => (
        <div className="flex max-w-xs flex-wrap gap-1">
          {treatmentIds(row.original).map((id) => (
            <span key={id} className="rounded-md px-1.5 py-0.5 text-xs" style={{ background: '#F0FDFA', color: 'var(--brand-dark)' }}>{showName(byId(id), lang)}</span>
          ))}
        </div>
      ),
    },
    {
      id: 'next', header: t.nextVisit,
      accessorFn: (r) => visitStart(nextVisit(r) ?? { planned_date: null, confirmed_date: null }) ?? '',
      sortUndefined: 'last',
      cell: ({ row }) => {
        const v = nextVisit(row.original)
        if (!v) return null
        const c = STATUS_COLORS[v.status]
        return (
          <div>
            <p className="flex items-center gap-1.5 whitespace-nowrap text-sm">
              <span className="h-2 w-2 rounded-full" style={{ background: c.solid }} />
              {fmtDate(visitStart(v))}
            </p>
            <p className="text-xs" style={{ color: 'var(--muted)' }}>{showName(byId(v.stage_id), lang)}</p>
          </div>
        )
      },
    },
    { id: 'coordinator', header: t.coordinator, accessorFn: (r) => profileName(r.coordinator_id) },
    { accessorKey: 'rating', header: t.rating, cell: ({ row }) => <Stars value={row.original.rating} /> },
    {
      id: 'actions', header: '', enableSorting: false,
      cell: ({ row }) => (
        <div className="flex gap-1" onClick={(e) => e.stopPropagation()}>
          <button className="rounded p-1.5 hover:bg-gray-100" onClick={() => router.push(`/dashboard/patients/${row.original.id}?tab=visits`)} title={t.visits}><CalendarPlus size={15} color="var(--brand)" /></button>
          <button className="rounded p-1.5 hover:bg-gray-100" onClick={() => setEditing(row.original)} title={t.edit}><Pencil size={15} color="#6B7280" /></button>
          <button className="rounded p-1.5 hover:bg-gray-100" onClick={() => remove(row.original)} title={t.delete}><Trash2 size={15} color="#DC2626" /></button>
        </div>
      ),
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
  ], [t, lang, byId, partnerName, profileName, comm])

  return (
    <div>
      <PageHeader title={`${t.patients}${loading ? '' : ` (${data.length})`}`}>
         <input className="input !w-100" placeholder={t.search} value={search} onChange={(e) => setSearch(e.target.value)} />
        <div className="w-40"><LookupSelect items={list('country')} value={country} onChange={setCountry} lang={lang} placeholder={`${t.country}: ${t.all}`} /></div>
        <div className="w-40"><LookupSelect items={list('source')} value={source} onChange={setSource} lang={lang} placeholder={`${t.source}: ${t.all}`} /></div>
        <select className="input !w-48" value={clinic ?? ''} onChange={(e) => setClinic(e.target.value ? Number(e.target.value) : null)}>
          <option value="">{t.clinic}: {t.all}</option>
          {clinics.map((c) => <option key={c.id} value={c.id}>{c.company}</option>)}
        </select>
       
        <button className="btn btn-primary" onClick={() => setEditing('new')}><Plus size={16} /> {t.newPatient}</button>
      </PageHeader>

      <DataTable
        data={data}
        columns={columns}
        globalFilter={search}
        emptyText={loading ? t.loading : t.noData}
        onRowClick={(r) => router.push(`/dashboard/patients/${r.id}`)}
      />

      {editing && (
        <PatientForm
          patient={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={(id) => {
            const wasNew = editing === 'new'
            setEditing(null)
            if (wasNew) router.push(`/dashboard/patients/${id}`)
            else load()
          }}
        />
      )}
    </div>
  )
}
