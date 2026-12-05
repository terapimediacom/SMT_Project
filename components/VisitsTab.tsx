'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { NotesTip, fmtDate } from '@/components/ui'
import { StatusBadge, TreatmentForm, VisitForm } from '@/components/VisitForms'
import { useLang } from '@/lib/i18n'
import { showName, useLookups } from '@/lib/lookups'
import { supabase } from '@/lib/supabase/client'
import { deleteGcalEvent, syncVisit } from '@/lib/gcal-client'
import type { Patient, Visit, VisitTreatment } from '@/lib/types'
import { money, sumByCurrency, visitStart } from '@/lib/visits'

async function fetchVisits(patientId: number) {
  const { data } = await supabase()
    .from('visits')
    .select('*, visit_treatments(*)')
    .eq('patient_id', patientId)
    .order('created_at')
  const visits = (data ?? []) as Visit[]
  for (const v of visits) v.visit_treatments?.sort((a, b) => a.id - b.id)
  return visits.sort((a, b) => (visitStart(a) ?? '9999').localeCompare(visitStart(b) ?? '9999') || a.id - b.id)
}

export function VisitsTab({ patient, onChanged }: { patient: Patient; onChanged?: () => void }) {
  const { t, lang } = useLang()
  const { byId, list, partners } = useLookups()
  const [visits, setVisits] = useState<Visit[] | null>(null)
  const [visitModal, setVisitModal] = useState<Visit | 'new' | null>(null)
  const [treatmentModal, setTreatmentModal] = useState<{ visit: Visit; row: VisitTreatment | null } | null>(null)

  const load = useCallback(async () => setVisits(await fetchVisits(patient.id)), [patient.id])

  useEffect(() => {
    let alive = true
    fetchVisits(patient.id).then((v) => { if (alive) setVisits(v) })
    return () => { alive = false }
  }, [patient.id])

  const changed = () => { load(); onChanged?.() }

  const allRows = useMemo(() => (visits ?? []).flatMap((v) => v.visit_treatments ?? []), [visits])

  // defaults for a new visit / treatment
  const stages = list('stage')
  const nextStage = stages.find((s) => s.code === `VISIT_${(visits?.filter((v) => byId(v.stage_id)?.code?.startsWith('VISIT_')).length ?? 0) + 1}`)
  const lastVisit = visits?.[visits.length - 1]
  const lastCurrency = [...allRows].reverse().find((r) => r.currency_id)?.currency_id
    ?? list('currency').find((c) => c.code === 'GBP')?.id ?? null

  async function deleteVisit(v: Visit) {
    if (!confirm(`${t.confirmDelete}\n\n${showName(byId(v.stage_id), lang)}`)) return
    const { error } = await supabase().from('visits').delete().eq('id', v.id)
    if (error) return alert(error.message)
    deleteGcalEvent(v.gcal_event_id)
    changed()
  }

  async function deleteTreatment(r: VisitTreatment) {
    if (!confirm(t.confirmDelete)) return
    await supabase().from('visit_treatments').delete().eq('id', r.id)
    syncVisit(r.visit_id)
    changed()
  }

  if (!visits) return <p className="text-sm" style={{ color: 'var(--muted)' }}>{t.loading}</p>

  const totals = {
    offer: sumByCurrency(allRows, (r) => r.currency_id, (r) => r.offer_price),
    real: sumByCurrency(allRows, (r) => r.currency_id, (r) => r.real_price),
    expected: sumByCurrency(allRows, (r) => r.currency_id, (r) => r.commission_expected),
    realCom: sumByCurrency(allRows, (r) => r.currency_id, (r) => r.commission_real),
  }
  const fmtTotals = (xs: { currencyId: number; total: number }[]) =>
    xs.length ? xs.map((x) => money(x.total, byId(x.currencyId))).join(' · ') : '—'

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="text-sm" style={{ color: '#6B7280' }}>{visits.length} {t.visits.toLowerCase()}</div>
        <button className="btn btn-primary" onClick={() => setVisitModal('new')}><Plus size={16} /> {t.newVisit}</button>
      </div>

      {visits.length === 0 && (
        <div className="card p-10 text-center text-sm" style={{ color: 'var(--muted)' }}>{t.noVisits}</div>
      )}

      {visits.map((v) => {
        const rows = v.visit_treatments ?? []
        const clinic = partners.find((p) => p.id === v.clinic_id)?.company
        return (
          <div key={v.id} className="card overflow-hidden" style={{ opacity: v.status === 'cancelled' || v.status === 'postponed' ? 0.6 : 1 }}>
            <div className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3" style={{ borderColor: 'var(--border)', background: 'var(--page-tint)' }}>
              <div className="flex flex-wrap items-center gap-3">
                <span className="font-semibold">{showName(byId(v.stage_id), lang) || '—'}</span>
                <StatusBadge status={v.status} />
                {clinic && <span className="text-sm" style={{ color: '#4B5563' }}>{clinic}</span>}
              </div>
              <div className="flex flex-wrap items-center gap-4 text-xs" style={{ color: '#6B7280' }}>
                {v.planned_date && <span>🟠 {fmtDate(v.planned_date)}</span>}
                {v.confirmed_date && <span>🟣 {fmtDate(v.confirmed_date)}</span>}
                {v.completed_date && <span>✅ {fmtDate(v.completed_date)}</span>}
                <div className="flex items-center">
                  <NotesTip notes={v.notes} />
                  <button className="rounded p-1.5 hover:bg-gray-200" onClick={() => setVisitModal(v)} title={t.edit}><Pencil size={14} color="#6B7280" /></button>
                  <button className="rounded p-1.5 hover:bg-gray-200" onClick={() => deleteVisit(v)} title={t.delete}><Trash2 size={14} color="#DC2626" /></button>
                </div>
              </div>
            </div>

            {rows.length > 0 && (
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs uppercase" style={{ color: '#9CA3AF' }}>
                    <th className="px-4 py-2 font-medium">{t.treatment}</th>
                    <th className="px-2 py-2 font-medium">{t.quantity}</th>
                    <th className="px-2 py-2 text-right font-medium">{t.offerPrice}</th>
                    <th className="px-2 py-2 text-right font-medium">{t.realPrice}</th>
                    <th className="px-2 py-2 text-right font-medium">{t.commissionRate}</th>
                    <th className="px-2 py-2 text-right font-medium">{t.commission}</th>
                    <th className="w-24 px-2 py-2" />
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => {
                    const cur = byId(r.currency_id)
                    const isReal = r.commission_real != null
                    return (
                      <tr key={r.id} className="border-t" style={{ borderColor: 'var(--border)' }}>
                        <td className="px-4 py-2">
                          <div className="font-medium">{showName(byId(r.treatment_id), lang)}</div>
                          <div className="text-xs" style={{ color: 'var(--muted)' }}>{showName(byId(byId(r.treatment_id)?.parent_id), lang)}</div>
                        </td>
                        <td className="px-2 py-2">{r.quantity}</td>
                        <td className="px-2 py-2 text-right">{money(r.offer_price, cur)}</td>
                        <td className="px-2 py-2 text-right">{money(r.real_price, cur)}</td>
                        <td className="px-2 py-2 text-right">{r.commission_rate}%</td>
                        <td className="px-2 py-2 text-right">
                          {isReal
                            ? <span className="font-semibold" style={{ color: 'var(--brand)' }}>{money(r.commission_real, cur)}</span>
                            : <span className="italic" style={{ color: '#9CA3AF' }}>{money(r.commission_expected, cur)} <span className="text-xs">({t.estimated})</span></span>}
                        </td>
                        <td className="px-2 py-2">
                          <div className="flex items-center justify-end">
                            <NotesTip notes={r.notes} />
                            <button className="rounded p-1.5 hover:bg-gray-100" onClick={() => setTreatmentModal({ visit: v, row: r })} title={t.edit}><Pencil size={14} color="#6B7280" /></button>
                            <button className="rounded p-1.5 hover:bg-gray-100" onClick={() => deleteTreatment(r)} title={t.delete}><Trash2 size={14} color="#DC2626" /></button>
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            )}

            <div className="border-t px-4 py-2" style={{ borderColor: 'var(--border)' }}>
              <button className="inline-flex items-center gap-1 text-sm font-medium" style={{ color: 'var(--brand)' }} onClick={() => setTreatmentModal({ visit: v, row: null })}>
                <Plus size={15} /> {t.addTreatment}
              </button>
            </div>
          </div>
        )
      })}

      {allRows.length > 0 && (
        <div className="card grid grid-cols-2 gap-4 p-4 text-sm lg:grid-cols-4">
          <div><div className="label">{t.offerPrice}</div>{fmtTotals(totals.offer)}</div>
          <div><div className="label">{t.realPrice}</div>{fmtTotals(totals.real)}</div>
          <div><div className="label">{t.commissionExpected}</div><span className="italic" style={{ color: '#6B7280' }}>{fmtTotals(totals.expected)}</span></div>
          <div><div className="label">{t.commissionReal}</div><span className="font-semibold" style={{ color: 'var(--brand)' }}>{fmtTotals(totals.realCom)}</span></div>
        </div>
      )}

      {visitModal && (
        <VisitForm
          patientId={patient.id}
          visit={visitModal === 'new' ? null : visitModal}
          defaults={{ stage_id: nextStage?.id ?? null, clinic_id: lastVisit?.clinic_id ?? patient.first_clinic_id }}
          onClose={() => setVisitModal(null)}
          onSaved={() => { setVisitModal(null); changed() }}
        />
      )}
      {treatmentModal && (
        <TreatmentForm
          visit={treatmentModal.visit}
          patient={patient}
          row={treatmentModal.row}
          defaultCurrencyId={lastCurrency}
          onClose={() => setTreatmentModal(null)}
          onSaved={() => { setTreatmentModal(null); changed() }}
        />
      )}
    </div>
  )
}
