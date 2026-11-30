'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useParams, useSearchParams } from 'next/navigation'
import { AlertCircle, ArrowLeft, Pencil, Send, Trash2 } from 'lucide-react'
import { PatientForm } from '@/components/PatientForm'
import { VisitsTab } from '@/components/VisitsTab'
import { CommissionTab } from '@/components/CommissionTab'
import { Stars, ageFrom, fmtDate } from '@/components/ui'
import { useLang } from '@/lib/i18n'
import { showName, useLookups } from '@/lib/lookups'
import { supabase } from '@/lib/supabase/client'
import type { Patient, PatientNote } from '@/lib/types'

type Tab = 'general' | 'visits' | 'commission' | 'notes'

async function fetchPatient(id: number) {
  const sb = supabase()
  const [p, n] = await Promise.all([
    sb.from('patients').select('*').eq('id', id).maybeSingle(),
    sb.from('patient_notes').select('*').eq('patient_id', id).order('created_at', { ascending: false }),
  ])
  return { patient: (p.data ?? null) as Patient | null, notes: (n.data ?? []) as PatientNote[] }
}

export default function PatientDetailPage() {
  const { id } = useParams<{ id: string }>()
  const patientId = Number(id)
  const { t, lang } = useLang()
  const { byId, partners, profiles } = useLookups()
  const [patient, setPatient] = useState<Patient | null>(null)
  const [notFound, setNotFound] = useState(false)
  const [notes, setNotes] = useState<PatientNote[]>([])
  const search = useSearchParams()
  const initialTab = search.get('tab')
  const [tab, setTab] = useState<Tab>(
    initialTab === 'visits' || initialTab === 'commission' || initialTab === 'notes' ? initialTab : 'general',
  )
  const [editing, setEditing] = useState(false)
  const [noteText, setNoteText] = useState('')
  const [busy, setBusy] = useState(false)

  const apply = useCallback((d: Awaited<ReturnType<typeof fetchPatient>>) => {
    setNotFound(!d.patient)
    setPatient(d.patient)
    setNotes(d.notes)
  }, [])
  const load = useCallback(async () => apply(await fetchPatient(patientId)), [apply, patientId])

  useEffect(() => {
    let alive = true
    fetchPatient(patientId).then((d) => { if (alive) apply(d) })
    return () => { alive = false }
  }, [apply, patientId])

  async function addNote() {
    if (!noteText.trim()) return
    setBusy(true)
    const { error } = await supabase().from('patient_notes').insert({ patient_id: patientId, body: noteText.trim() })
    setBusy(false)
    if (error) return alert(error.message)
    setNoteText('')
    load()
  }

  async function deleteNote(n: PatientNote) {
    if (!confirm(t.confirmDelete)) return
    await supabase().from('patient_notes').delete().eq('id', n.id)
    load()
  }

  const back = (
    <Link href="/dashboard/patients" className="mb-4 inline-flex items-center gap-1 text-sm" style={{ color: '#6B7280' }}>
      <ArrowLeft size={15} /> {t.backToList}
    </Link>
  )

  if (notFound) return <div>{back}<div className="card p-10 text-center" style={{ color: 'var(--muted)' }}>{t.noData}</div></div>
  if (!patient) return <div>{back}<p style={{ color: 'var(--muted)' }}>{t.loading}</p></div>

  const age = ageFrom(patient.birth_date)
  const profileName = (uid: string | null) => profiles.find((p) => p.id === uid)?.full_name ?? ''
  const info: [string, React.ReactNode][] = [
    [t.phone, patient.phone],
    [t.email, patient.email],
    [t.birthDate, patient.birth_date ? `${fmtDate(patient.birth_date)} (${age} ${t.yo})` : ''],
    [t.country, showName(byId(patient.country_id), lang)],
    [t.city, showName(byId(patient.city_id), lang)],
    [t.source, showName(byId(patient.source_id), lang)],
    [t.firstClinic, partners.find((p) => p.id === patient.first_clinic_id)?.company],
    [t.coordinator, profileName(patient.coordinator_id)],
    [t.rating, <Stars key="r" value={patient.rating} />],
    [t.createdAt, fmtDate(patient.created_at)],
  ]

  const tabs: { key: Tab; label: string }[] = [
    { key: 'general', label: t.general },
    { key: 'visits', label: t.visits },
    { key: 'commission', label: t.commission },
    { key: 'notes', label: `${t.notes} (${notes.length})` },
  ]

  return (
    <div>
      {back}
      <div className="mb-5 flex items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-semibold">
            {patient.full_name}
            {patient.blacklist && <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-xs font-medium text-red-700"><AlertCircle size={12} /> {t.blacklist}</span>}
          </h1>
          <p className="text-sm" style={{ color: 'var(--muted)' }}>
            #{patient.id} · {[showName(byId(patient.country_id), lang), showName(byId(patient.city_id), lang)].filter(Boolean).join(', ')}
          </p>
        </div>
        <button className="btn btn-ghost" onClick={() => setEditing(true)}><Pencil size={15} /> {t.edit}</button>
      </div>

      <div className="mb-4 flex gap-1 border-b" style={{ borderColor: 'var(--border)' }}>
        {tabs.map((tb) => (
          <button
            key={tb.key}
            onClick={() => setTab(tb.key)}
            className="-mb-px border-b-2 px-4 py-2 text-sm"
            style={tab === tb.key ? { borderColor: 'var(--brand)', color: 'var(--brand)', fontWeight: 600 } : { borderColor: 'transparent', color: '#6B7280' }}
          >
            {tb.label}
          </button>
        ))}
      </div>

      {tab === 'general' && (
        <div className="card grid grid-cols-1 gap-x-8 gap-y-4 p-5 sm:grid-cols-2 lg:grid-cols-3">
          {info.map(([k, v]) => (
            <div key={k}>
              <div className="label">{k}</div>
              <div className="text-sm">{v || <span style={{ color: 'var(--muted)' }}>—</span>}</div>
            </div>
          ))}
        </div>
      )}

      {tab === 'visits' && <VisitsTab patient={patient} />}

      {tab === 'commission' && <CommissionTab patient={patient} />}

      {tab === 'notes' && (
        <div className="space-y-3">
          <div className="card p-3">
            <textarea
              className="input"
              rows={3}
              placeholder={t.notePlaceholder}
              value={noteText}
              onChange={(e) => setNoteText(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) addNote() }}
            />
            <div className="mt-2 flex justify-end">
              <button className="btn btn-primary" disabled={busy || !noteText.trim()} onClick={addNote}><Send size={15} /> {t.addNote}</button>
            </div>
          </div>
          {notes.map((n) => (
            <div key={n.id} className="card group p-4">
              <div className="mb-1 flex items-center justify-between text-xs" style={{ color: 'var(--muted)' }}>
                <span>
                  {profileName(n.user_id)} · {new Date(n.created_at).toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short' })}
                </span>
                <button className="invisible rounded p-1 hover:bg-gray-100 group-hover:visible" onClick={() => deleteNote(n)} title={t.delete}><Trash2 size={14} color="#DC2626" /></button>
              </div>
              <p className="whitespace-pre-wrap text-sm">{n.body}</p>
            </div>
          ))}
        </div>
      )}

      {editing && (
        <PatientForm
          patient={patient}
          onClose={() => setEditing(false)}
          onSaved={() => { setEditing(false); load() }}
        />
      )}
    </div>
  )
}
