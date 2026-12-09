'use client'

import { useState } from 'react'
import { Plus, X } from 'lucide-react'
import { Field, LookupSelect, Modal } from '@/components/ui'
import { useLang } from '@/lib/i18n'
import { showName, useLookups } from '@/lib/lookups'
import { supabase } from '@/lib/supabase/client'
import { syncVisit } from '@/lib/gcal-client'
import type { Patient, Visit, VisitStatus, VisitTreatment } from '@/lib/types'
import { STATUS_COLORS, defaultRate, deriveStatus, money } from '@/lib/visits'

// ---------------------------------------------------------------- Visit

/** treatment · qty · currency · offer · real · % · remove */
const GRID = 'minmax(0,3fr) 4rem 6.5rem minmax(0,1.4fr) minmax(0,1.4fr) 4.5rem 1.75rem'

type Row = { treatmentId: number | null; qty: string; currencyId: number | null; offer: string; real: string; rate: string; rateTouched: boolean }

/** Treatment picker grouped by category (Dental, Plastic Surgery …). */
export function TreatmentSelect({ value, onChange, autoFocus }: { value: number | null; onChange: (id: number | null) => void; autoFocus?: boolean }) {
  const { lang } = useLang()
  const { list } = useLookups()
  return (
    <select className="input" autoFocus={autoFocus} value={value ?? ''} onChange={(e) => onChange(e.target.value ? Number(e.target.value) : null)}>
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
  )
}

/**
 * Add / edit a visit. A NEW visit is entered in one go: stage, clinic, dates AND its treatments with prices
 * (e.g. "Visit - 1 · All on 4 · £4,000"). Editing an existing visit changes only the visit; its treatments
 * are edited on their own rows.
 */
export function VisitForm({ patientId, patient, visit, defaults, defaultCurrencyId, onClose, onSaved }: {
  patientId: number
  patient?: Patient
  visit: Visit | null
  defaults?: { stage_id?: number | null; clinic_id?: number | null }
  defaultCurrencyId?: number | null
  onClose: () => void
  onSaved: () => void
}) {
  const { t, lang } = useLang()
  const { list, clinics, byId } = useLookups()
  const [stageId, setStageIdState] = useState<number | null>(visit?.stage_id ?? defaults?.stage_id ?? null)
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

  const gbp = list('currency').find((c) => c.code === 'GBP')?.id ?? null
  const rateFor = (stage: number | null) => String(defaultRate(byId(stage), byId(patient?.source_id)))
  const newRow = (stage = stageId): Row => ({ treatmentId: null, qty: '1', currencyId: defaultCurrencyId ?? gbp, offer: '', real: '', rate: rateFor(stage), rateTouched: false })
  const [rows, setRows] = useState<Row[]>(() => (visit ? [] : [newRow()]))
  const setRow = (i: number, patch: Partial<Row>) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)))

  // a new stage brings its default commission (Revision = 0%) to rows whose rate was not typed by hand
  const setStageId = (id: number | null) => {
    setStageIdState(id)
    setRows((rs) => rs.map((r) => (r.rateTouched ? r : { ...r, rate: rateFor(id) })))
  }

  const dates = { planned_date: planned || null, confirmed_date: confirmed || null, completed_date: completed || null }
  const status = deriveStatus(dates, manual || null)
  const num = (s: string) => (s.trim() === '' ? null : Number(s))

  // live commission preview, per currency: (real ?? offer) × rate
  const preview = new Map<number, number>()
  for (const r of rows) {
    const base = num(r.real) ?? num(r.offer)
    const rate = num(r.rate)
    if (r.currencyId == null || base == null || rate == null) continue
    preview.set(r.currencyId, (preview.get(r.currencyId) ?? 0) + (base * rate) / 100)
  }
  const commissionPreview = [...preview.entries()].map(([c, v]) => money(v, byId(c))).join(' · ')

  async function save() {
    setBusy(true); setError('')
    const payload = { patient_id: patientId, stage_id: stageId, clinic_id: clinicId, ...dates, status, notes: notes || null }
    const res = visit
      ? await supabase().from('visits').update(payload).eq('id', visit.id).select('id').single()
      : await supabase().from('visits').insert(payload).select('id').single()
    if (res.error) { setBusy(false); return setError(res.error.message) }
    const items = rows.filter((r) => r.treatmentId)
    if (!visit && items.length) {
      const { error } = await supabase().from('visit_treatments').insert(items.map((r) => ({
        visit_id: res.data.id,
        treatment_id: r.treatmentId,
        quantity: Number(r.qty) || 1,
        currency_id: r.currencyId,
        offer_price: num(r.offer),
        real_price: num(r.real),
        commission_rate: num(r.rate) ?? 0,
      })))
      if (error) { setBusy(false); return setError(error.message) }
    }
    setBusy(false)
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
      </div>

      {/* treatments of a new visit — entered together with the visit */}
      {!visit && (
        <div className="mt-4 rounded-xl p-3" style={{ background: 'var(--bg)', border: '1px solid var(--border)' }}>
          <div className="mb-2 text-xs font-semibold uppercase tracking-wide" style={{ color: '#6B7280' }}>{t.treatments}</div>
          <div className="space-y-2">
            {rows.map((r, i) => (
              <div key={i} className="grid items-end gap-2" style={{ gridTemplateColumns: GRID }}>
                <Field label={i === 0 ? t.treatment : ''}><TreatmentSelect value={r.treatmentId} onChange={(v) => setRow(i, { treatmentId: v })} autoFocus={i === 0} /></Field>
                <Field label={i === 0 ? t.quantity : ''}><input className="input" type="number" min={1} value={r.qty} onChange={(e) => setRow(i, { qty: e.target.value })} /></Field>
                <Field label={i === 0 ? t.currency : ''}><LookupSelect items={list('currency')} value={r.currencyId} onChange={(v) => setRow(i, { currencyId: v })} lang={lang} /></Field>
                <Field label={i === 0 ? t.offerPrice : ''}><input className="input" type="number" step="0.01" value={r.offer} onChange={(e) => setRow(i, { offer: e.target.value })} /></Field>
                <Field label={i === 0 ? t.realPrice : ''}><input className="input" type="number" step="0.01" placeholder="—" value={r.real} onChange={(e) => setRow(i, { real: e.target.value })} /></Field>
                <Field label={i === 0 ? t.commissionRate : ''}><input className="input" type="number" step="0.5" title={t.rateHint} value={r.rate} onChange={(e) => setRow(i, { rate: e.target.value, rateTouched: true })} /></Field>
                <div className="flex h-[38px] items-center justify-center">
                  {rows.length > 1 && <button className="rounded p-1 hover:bg-white" onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))} title={t.delete}><X size={14} /></button>}
                </div>
              </div>
            ))}
          </div>
          {commissionPreview && <div className="mt-2 text-right text-xs" style={{ color: '#6B7280' }}>{t.commission}: <span className="font-semibold" style={{ color: 'var(--brand)' }}>{commissionPreview}</span></div>}
          <button className="mt-2 inline-flex items-center gap-1 text-sm font-medium" style={{ color: 'var(--brand)' }}
            onClick={() => setRows((rs) => [...rs, { ...newRow(), currencyId: rs[rs.length - 1]?.currencyId ?? newRow().currencyId }])}>
            <Plus size={14} /> {t.addTreatment}
          </button>
        </div>
      )}

      <div className="mt-4 grid grid-cols-3 gap-3">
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

