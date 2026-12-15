'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import {
  AlertTriangle, ArrowLeft, Building2, CalendarClock, HandCoins, Mail, MapPin, Megaphone, MessageCircle, Pencil, Phone,
  Plus, Send, StickyNote, Trash2, UserRound,
} from 'lucide-react'
import { PatientForm } from '@/components/PatientForm'
import { PaymentEditForm, PaymentForm, receivedNote } from '@/components/PaymentForm'
import { VisitsTab } from '@/components/VisitsTab'
import { Stars, ageFrom, fmtDate } from '@/components/ui'
import { useLang } from '@/lib/i18n'
import { showName, useLookups } from '@/lib/lookups'
import { supabase } from '@/lib/supabase/client'
import { buildBalances, fetchFinance, groupBalances } from '@/lib/finance'
import { TINT } from '@/lib/theme'
import type { CommissionPayment, Patient, PatientNote } from '@/lib/types'
import { STATUS_COLORS, money, visitStart } from '@/lib/visits'

async function fetchPatient(id: number) {
  const sb = supabase()
  const [p, n, fin] = await Promise.all([
    sb.from('patients').select('*').eq('id', id).maybeSingle(),
    sb.from('patient_notes').select('*').eq('patient_id', id).order('created_at', { ascending: false }),
    fetchFinance({ patientId: id }),
  ])
  return { patient: (p.data ?? null) as Patient | null, notes: (n.data ?? []) as PatientNote[], fin }
}

/** Patient card — everything on one screen (Bondlio style): identity on top, visits left, commission + notes right. */
export default function PatientDetailPage() {
  const { id } = useParams<{ id: string }>()
  const patientId = Number(id)
  const router = useRouter()
  const { t, lang } = useLang()
  const { byId, partners, profiles } = useLookups()
  const [d, setD] = useState<Awaited<ReturnType<typeof fetchPatient>> | null>(null)
  const [editing, setEditing] = useState(false)
  const [paying, setPaying] = useState(false)
  const [editPay, setEditPay] = useState<CommissionPayment | null>(null)
  const [visitsKey, setVisitsKey] = useState(0)
  const [noteText, setNoteText] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => setD(await fetchPatient(patientId)), [patientId])
  useEffect(() => {
    let alive = true
    fetchPatient(patientId).then((x) => { if (alive) setD(x) })
    return () => { alive = false }
  }, [patientId])

  const balances = useMemo(() => (d ? buildBalances(d.fin.visits, d.fin.payments) : []), [d])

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

  async function deletePayment(pid: number) {
    if (!confirm(t.confirmDelete)) return
    await supabase().from('commission_payments').delete().eq('id', pid)
    load()
  }

  if (!d) return <p className="text-sm" style={{ color: 'var(--muted)' }}>{t.loading}</p>
  const p = d.patient
  if (!p) return <div className="card p-10 text-center" style={{ color: 'var(--muted)' }}>{t.noData}</div>

  const age = ageFrom(p.birth_date)
  const waDigits = (p.phone ?? '').replace(/\D/g, '')
  const profileName = (uid: string | null) => profiles.find((x) => x.id === uid)?.full_name ?? ''
  const clinic = partners.find((x) => x.id === p.first_clinic_id)?.company
  const location = [showName(byId(p.city_id), lang), showName(byId(p.country_id), lang)].filter(Boolean).join(', ')
  const activeVisits = d.fin.visits.filter((v) => v.status !== 'cancelled' && v.status !== 'postponed')
  const next = activeVisits
    .filter((v) => v.status === 'planned' || v.status === 'confirmed')
    .sort((a, b) => (visitStart(a) ?? '9999').localeCompare(visitStart(b) ?? '9999'))[0]
  const byCurrency = [...groupBalances(balances, (b) => String(b.currencyId)).entries()].map(([cur, g]) => ({ cur: Number(cur), ...g }))
  const initials = p.full_name.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase()
  const pill = 'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold'

  return (
    <div className="space-y-3">
      {/* ---------- identity ---------- */}
      <div className="card overflow-hidden" style={{ borderColor: p.blacklist ? '#FCA5A5' : undefined }}>
        <div className="flex flex-wrap items-center gap-3 px-4 py-3" style={{ background: p.blacklist ? '#fff1f1' : TINT.patients }}>
          <button onClick={() => router.push('/dashboard/patients')} className="rounded-lg p-1 hover:bg-white/70" title={t.backToList}>
            <ArrowLeft size={18} />
          </button>
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-sm font-bold text-white" style={{ background: p.blacklist ? '#EF4444' : 'var(--brand)' }}>
            {initials}
          </div>
          <div className="min-w-[220px] flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg font-bold">{p.full_name}</h1>
              <span className="text-xs" style={{ color: '#6B7280' }}>#{p.id}</span>
              {p.blacklist && <span className={pill} style={{ background: '#EF4444', color: '#fff' }}><AlertTriangle size={12} /> {t.blacklist}</span>}
              <Stars value={p.rating} size={13} />
            </div>
            <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs" style={{ color: '#374151' }}>
              {p.phone && <a href={`tel:${p.phone}`} className="inline-flex items-center gap-1 hover:underline"><Phone size={12} color="var(--brand)" /> {p.phone}</a>}
              {waDigits.length >= 8 && <a href={`https://wa.me/${waDigits}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 hover:underline"><MessageCircle size={12} color="#16A34A" /> WhatsApp</a>}
              {p.email && <a href={`mailto:${p.email}`} className="inline-flex items-center gap-1 hover:underline"><Mail size={12} color="var(--brand)" /> {p.email}</a>}
              {location && <span className="inline-flex items-center gap-1"><MapPin size={12} color="var(--brand)" /> {location}</span>}
              {p.source_id && <span className="inline-flex items-center gap-1"><Megaphone size={12} color="var(--brand)" /> {showName(byId(p.source_id), lang)}</span>}
              {clinic && <span className="inline-flex items-center gap-1"><Building2 size={12} color="var(--brand)" /> {clinic}</span>}
              {p.coordinator_id && <span className="inline-flex items-center gap-1"><UserRound size={12} color="var(--brand)" /> {profileName(p.coordinator_id)}</span>}
              {age != null && <span style={{ color: '#6B7280' }}>{age} {t.yo} · {fmtDate(p.birth_date)}</span>}
            </div>
          </div>
          <button onClick={() => setEditing(true)} className="btn btn-ghost !py-1.5"><Pencil size={13} /> {t.edit}</button>
        </div>

        {/* summary badges */}
        <div className="flex flex-wrap items-center gap-2 px-4 py-2" style={{ borderTop: '1px solid var(--border)' }}>
          <span className={pill} style={{ background: TINT.calendar, color: '#1D4ED8' }}>
            <CalendarClock size={13} /> {activeVisits.length} <span className="font-normal">{t.visits.toLowerCase()}</span>
          </span>
          {next && (
            <span className={pill} style={{ background: STATUS_COLORS[next.status].bg, color: STATUS_COLORS[next.status].fg }}>
              {t.nextVisit}: {fmtDate(visitStart(next))} · {showName(byId(next.stage_id), lang)}
            </span>
          )}
          {byCurrency.map((g) => {
            const open = g.remaining > 0.004
            const c = byId(g.cur)
            return (
              <span key={g.cur} className={pill} style={{ background: open ? '#fff7ed' : '#ecfdf5', color: open ? '#C2410C' : '#15803D' }}
                title={`${t.earned} ${money(g.earned, c)} · ${t.paid} ${money(g.paid, c)}`}>
                <HandCoins size={13} /> {open ? `${t.remaining} ${money(g.remaining, c)}` : `${money(g.earned, c)} ✓`}
              </span>
            )
          })}
          <span className="flex-1" />
          <span className="text-xs" style={{ color: 'var(--muted)' }}>{t.createdAt} {fmtDate(p.created_at)}</span>
        </div>
      </div>

      {/* ---------- visits (left) · commission + notes (right) ---------- */}
      <div className="grid grid-cols-1 items-start gap-3 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <VisitsTab key={visitsKey} patient={p} onChanged={load} />

        <div className="space-y-3">
          {/* commission */}
          <section className="card overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3" style={{ background: TINT.commissions, borderBottom: '1px solid var(--border)' }}>
              <h2 className="inline-flex items-center gap-2 text-sm font-semibold"><HandCoins size={15} /> {t.commission}</h2>
              <button className="inline-flex items-center gap-1 text-xs font-semibold" style={{ color: 'var(--brand)' }} onClick={() => setPaying(true)}>
                <Plus size={13} /> {t.recordPayment}
              </button>
            </div>
            {byCurrency.length === 0 && <p className="p-4 text-sm" style={{ color: 'var(--muted)' }}>{t.noData}</p>}
            {byCurrency.map((g) => {
              const c = byId(g.cur)
              const rows: [string, number, string?][] = [
                [t.expected, g.expected, '#9CA3AF'],
                [t.earned, g.earned],
                [t.paid, g.paid, '#15803D'],
              ]
              return (
                <div key={g.cur} className="px-4 py-3" style={{ borderBottom: '1px solid #F3F4F6' }}>
                  <div className="mb-1.5 text-xs font-semibold" style={{ color: '#6B7280' }}>{showName(c, lang)}</div>
                  {rows.map(([label, v, color]) => (
                    <div key={label} className="flex justify-between text-sm"><span style={{ color: '#6B7280' }}>{label}</span><span className="tabular-nums" style={{ color }}>{money(v, c)}</span></div>
                  ))}
                  <div className="mt-1 flex justify-between border-t pt-1 text-sm font-semibold" style={{ borderColor: '#F3F4F6' }}>
                    <span>{t.toBeCollected}</span>
                    <span className="tabular-nums" style={{ color: g.remaining > 0.004 ? '#C2410C' : '#15803D' }}>{money(g.remaining, c)}</span>
                  </div>
                </div>
              )
            })}
            {d.fin.payments.length > 0 && (
              <div className="px-4 py-3">
                <div className="mb-1.5 text-xs font-semibold" style={{ color: '#6B7280' }}>{t.payments}</div>
                <div className="space-y-1">
                  {d.fin.payments.map((pay) => (
                    <div key={pay.id} className="py-0.5 text-xs">
                      <div className="flex items-center gap-2">
                        <span className="w-16 shrink-0 tabular-nums" style={{ color: '#6B7280' }}>{fmtDate(pay.paid_at)}</span>
                        <span className="min-w-0 flex-1 truncate">{partners.find((x) => x.id === pay.partner_id)?.company}</span>
                        <span className="font-semibold tabular-nums">{money(pay.amount, byId(pay.currency_id))}</span>
                        <button className="rounded p-0.5 hover:bg-gray-100" onClick={() => setEditPay(pay)} title={t.edit}><Pencil size={12} color="#6B7280" /></button>
                        <button className="rounded p-0.5 hover:bg-gray-100" onClick={() => deletePayment(pay.id)} title={t.delete}><Trash2 size={12} color="#DC2626" /></button>
                      </div>
                      {receivedNote(pay, byId) && <p className="pl-[4.5rem] text-[11px]" style={{ color: '#6B7280' }}>← {receivedNote(pay, byId)}</p>}
                      {pay.notes?.trim() && <p className="whitespace-pre-wrap pl-[4.5rem] text-[11px] leading-snug" style={{ color: '#9CA3AF' }}>{pay.notes}</p>}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>

          {/* notes — right here, no separate tab */}
          <section className="card overflow-hidden">
            <div className="flex items-center gap-2 px-4 py-3 text-sm font-semibold" style={{ background: TINT.reports, borderBottom: '1px solid var(--border)' }}>
              <StickyNote size={15} /> {t.notes} {d.notes.length > 0 && <span className="text-xs font-normal" style={{ color: '#6B7280' }}>({d.notes.length})</span>}
            </div>
            <div className="p-3">
              <textarea className="input" rows={2} placeholder={t.notePlaceholder} value={noteText}
                onChange={(e) => setNoteText(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) addNote() }} />
              <div className="mt-2 flex justify-end">
                <button className="btn btn-primary !py-1.5 text-xs" disabled={busy || !noteText.trim()} onClick={addNote}><Send size={13} /> {t.addNote}</button>
              </div>
            </div>
            <div className="max-h-96 overflow-y-auto">
              {d.notes.map((n) => (
                <div key={n.id} className="group px-4 py-2.5" style={{ borderTop: '1px solid #F3F4F6' }}>
                  <div className="mb-0.5 flex items-center justify-between text-[11px]" style={{ color: 'var(--muted)' }}>
                    <span>{profileName(n.user_id) || '—'} · {new Date(n.created_at).toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short' })}</span>
                    <button className="invisible rounded p-0.5 hover:bg-gray-100 group-hover:visible" onClick={() => deleteNote(n)} title={t.delete}><Trash2 size={12} color="#DC2626" /></button>
                  </div>
                  <p className="whitespace-pre-wrap text-sm">{n.body}</p>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>

      {editing && (
        <PatientForm patient={p} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); load(); setVisitsKey((k) => k + 1) }} />
      )}
      {editPay && <PaymentEditForm payment={editPay} onClose={() => setEditPay(null)} onSaved={() => { setEditPay(null); load() }} />}
      {paying && (
        <PaymentForm
          balances={balances}
          initial={{ patientId: p.id, clinicId: balances.find((b) => b.remaining > 0.004)?.clinicId ?? p.first_clinic_id, currencyId: balances.find((b) => b.remaining > 0.004)?.currencyId }}
          onClose={() => setPaying(false)}
          onSaved={() => { setPaying(false); load() }}
        />
      )}
    </div>
  )
}
