'use client'

import { useState } from 'react'
import { Field, LookupSelect, Modal } from '@/components/ui'
import { useLang } from '@/lib/i18n'
import { showName, useLookups } from '@/lib/lookups'
import { supabase } from '@/lib/supabase/client'
import { syncVisit } from '@/lib/gcal-client'
import type { Patient, Visit, VisitStatus, VisitTreatment } from '@/lib/types'
import { STATUS_COLORS, defaultRate, deriveStatus, money } from '@/lib/visits'

// ---------------------------------------------------------------- Visit

/** Add / edit a visit. `defaults` pre-fills stage and clinic for a new visit. */
export function VisitForm({ patientId, visit, defaults, onClose, onSaved }: {
  patientId: number
  visit: Visit | null
  defaults?: { stage_id?: number | null; clinic_id?: number | null }
  onClose: () => void
  onSaved: () => void
}) {
  const { t, lang } = useLang()
  const { list, clinics } = useLookups()
  const [stageId, setStageId] = useState<number | null>(visit?.stage_id ?? defaults?.stage_id ?? null)
  const [clinicId, setClinicId] = useState<number | null>(visit?.clinic_id ?? defaults?.clinic_id ?? null)
  const [planned, setPlanned] = useState(visit?.planned_date ?? '')
  const [confirmed, setConfirmed] = useState(visit?.confirmed_date ?? '')
  const [completed, setCompleted] = useState(visit?.completed_date ?? '')
  const [manual, setManual] = useState<VisitStatus | ''>(
    visit && (visit.status === 'cancelled' || visit.status === 'postponed') ? visit.status : '',
  )
  const [notes, setNotes] = useState(visit?.notes ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const dates = { planned_date: planned || null, confirmed_date: confirmed || null, completed_date: completed || null }
  const status = deriveStatus(dates, manual || null)

  async function save() {
    setBusy(true); setError('')
    const payload = { patient_id: patientId, stage_id: stageId, clinic_id: clinicId, ...dates, status, notes: notes || null }
    const res = visit
      ? await supabase().from('visits').update(payload).eq('id', visit.id).select('id').single()
      : await supabase().from('visits').insert(payload).select('id').single()
    setBusy(false)
    if (res.error) return setError(res.error.message)
    syncVisit(res.data.id)
    onSaved()
  }

  return (
    <Modal title={visit ? t.editVisit : t.newVisit} onClose={onClose} wide>
      <div className="grid grid-cols-3 gap-3">
        <Field label={t.stage}>
          <LookupSelect items={list('stage')} value={stageId} onChange={setStageId} lang={lang} />
        </Field>
        <Field label={t.clinic} className="col-span-2">
          <select className="input" value={clinicId ?? ''} onChange={(e) => setClinicId(e.target.value ? Number(e.target.value) : null)}>
            <option value="">—</option>
            {clinics.map((c) => <option key={c.id} value={c.id}>{c.company}</option>)}
          </select>
        </Field>

        <Field label={`🟠 ${t.plannedDate}`}>
          <input className="input" type="date" value={planned} onChange={(e) => setPlanned(e.target.value)} />
        </Field>
        <Field label={`🟣 ${t.confirmedDate}`}>
          <input className="input" type="date" value={confirmed} onChange={(e) => setConfirmed(e.target.value)} />
        </Field>
        <Field label={`✅ ${t.completedDate}`}>
          <input className="input" type="date" value={completed} onChange={(e) => setCompleted(e.target.value)} />
        </Field>

        <Field label={t.status}>
          <select className="input" value={manual} onChange={(e) => setManual(e.target.value as VisitStatus | '')}>
            <option value="">{t.statusAuto}</option>
            <option value="cancelled">{t.statusLabels.cancelled}</option>
            <option value="postponed">{t.statusLabels.postponed}</option>
          </select>
        </Field>
        <div className="col-span-2 flex items-end pb-2 text-sm">
          → <StatusBadge status={status} className="ml-2" />
        </div>

        <Field label={t.notes} className="col-span-3">
          <textarea className="input" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
      </div>
      {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
      <div className="mt-5 flex justify-end gap-2">
        <button className="btn btn-ghost" onClick={onClose}>{t.cancel}</button>
        <button className="btn btn-primary" disabled={busy} onClick={save}>{busy ? t.saving : t.save}</button>
      </div>
    </Modal>
  )
}

// ---------------------------------------------------------------- Treatment

/** Add / edit a treatment row of a visit (prices + commission rate). */
export function TreatmentForm({ visit, patient, row, defaultCurrencyId, onClose, onSaved }: {
  visit: Visit
  patient: Patient
  row: VisitTreatment | null
  defaultCurrencyId: number | null
  onClose: () => void
  onSaved: () => void
}) {
  const { t, lang } = useLang()
  const { list, byId } = useLookups()
  const [treatmentId, setTreatmentId] = useState<number | null>(row?.treatment_id ?? null)
  const [qty, setQty] = useState(String(row?.quantity ?? 1))
  const [currencyId, setCurrencyId] = useState<number | null>(row?.currency_id ?? defaultCurrencyId)
  const [offer, setOffer] = useState(row?.offer_price != null ? String(row.offer_price) : '')
  const [real, setReal] = useState(row?.real_price != null ? String(row.real_price) : '')
  const [rate, setRate] = useState(String(row?.commission_rate ?? defaultRate(byId(visit.stage_id), byId(patient.source_id))))
  const [notes, setNotes] = useState(row?.notes ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const num = (s: string) => (s.trim() === '' ? null : Number(s))
  const cur = byId(currencyId)
  const expected = num(offer) != null && num(rate) != null ? (num(offer)! * num(rate)!) / 100 : null
  const realCom = num(real) != null && num(rate) != null ? (num(real)! * num(rate)!) / 100 : null

  async function save() {
    if (!treatmentId) return
    setBusy(true); setError('')
    const payload = {
      visit_id: visit.id,
      treatment_id: treatmentId,
      quantity: Number(qty) || 1,
      currency_id: currencyId,
      offer_price: num(offer),
      real_price: num(real),
      commission_rate: num(rate) ?? 0,
      notes: notes || null,
    }
    const res = row
      ? await supabase().from('visit_treatments').update(payload).eq('id', row.id)
      : await supabase().from('visit_treatments').insert(payload)
    setBusy(false)
    if (res.error) return setError(res.error.message)
    syncVisit(visit.id) // event title lists the treatments
    onSaved()
  }

  return (
    <Modal title={row ? t.editTreatment : t.addTreatment} onClose={onClose} wide>
      <div className="grid grid-cols-4 gap-3">
        <Field label={t.treatment} className="col-span-3">
          <select className="input" autoFocus value={treatmentId ?? ''} onChange={(e) => setTreatmentId(e.target.value ? Number(e.target.value) : null)}>
            <option value="">—</option>
            {list('treatment_category').map((cat) => {
              const items = list('treatment', cat.id)
              if (!items.length) return null
              return (
                <optgroup key={cat.id} label={showName(cat, lang)}>
                  {items.map((i) => <option key={i.id} value={i.id}>{showName(i, lang)}</option>)}
                </optgroup>
              )
            })}
          </select>
        </Field>
        <Field label={t.quantity}>
          <input className="input" type="number" min={1} value={qty} onChange={(e) => setQty(e.target.value)} />
        </Field>

        <Field label={t.currency}>
          <LookupSelect items={list('currency')} value={currencyId} onChange={setCurrencyId} lang={lang} />
        </Field>
        <Field label={t.offerPrice}>
          <input className="input" type="number" step="0.01" value={offer} onChange={(e) => setOffer(e.target.value)} />
        </Field>
        <Field label={t.realPrice}>
          <input className="input" type="number" step="0.01" placeholder={t.realPriceHint} value={real} onChange={(e) => setReal(e.target.value)} />
        </Field>
        <Field label={t.commissionRate}>
          <input className="input" type="number" step="0.5" title={t.rateHint} value={rate} onChange={(e) => setRate(e.target.value)} />
        </Field>

        <div className="col-span-4 grid grid-cols-2 gap-3 rounded-lg p-3 text-sm" style={{ background: 'var(--page-tint)' }}>
          <div>
            <div className="label">{t.commissionExpected}</div>
            <div className="italic" style={{ color: '#6B7280' }}>{expected != null ? money(expected, cur) : '—'}</div>
          </div>
          <div>
            <div className="label">{t.commissionReal}</div>
            <div className="font-semibold" style={{ color: 'var(--brand)' }}>{realCom != null ? money(realCom, cur) : '—'}</div>
          </div>
        </div>

        <Field label={t.notes} className="col-span-4">
          <input className="input" value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
      </div>
      {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
      <div className="mt-5 flex justify-end gap-2">
        <button className="btn btn-ghost" onClick={onClose}>{t.cancel}</button>
        <button className="btn btn-primary" disabled={busy || !treatmentId} onClick={save}>{busy ? t.saving : t.save}</button>
      </div>
    </Modal>
  )
}

// ---------------------------------------------------------------- Badge

export function StatusBadge({ status, className = '' }: { status: VisitStatus; className?: string }) {
  const { t } = useLang()
  const c = STATUS_COLORS[status]
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${className}`} style={{ background: c.bg, color: c.fg }}>
      <span className="h-1.5 w-1.5 rounded-full" style={{ background: c.solid }} />
      {t.statusLabels[status]}
    </span>
  )
}

