'use client'

import { useState } from 'react'
import { Field, LookupSelect, Modal, Stars } from '@/components/ui'
import { useLang } from '@/lib/i18n'
import { useLookups } from '@/lib/lookups'
import { supabase } from '@/lib/supabase/client'
import type { Patient } from '@/lib/types'

export type PatientFormValues = Omit<Patient, 'id' | 'created_at'>

const empty: PatientFormValues = {
  full_name: '', phone: '', email: '', birth_date: null,
  country_id: null, city_id: null, source_id: null, first_clinic_id: null,
  coordinator_id: null, agent_id: null, rating: 0, blacklist: false,
}

/** Add / edit patient modal. Calls onSaved with the saved row id. */
export function PatientForm({ patient, onClose, onSaved }: {
  patient: Patient | null
  onClose: () => void
  onSaved: (id: number) => void
}) {
  const { t, lang } = useLang()
  const { list, clinics, profiles } = useLookups()
  const [form, setForm] = useState<PatientFormValues>(patient ? { ...empty, ...patient } : empty)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const set = (patch: Partial<PatientFormValues>) => setForm((f) => ({ ...f, ...patch }))

  async function save() {
    if (!form.full_name.trim()) return
    setBusy(true); setError('')
    const payload = {
      full_name: form.full_name.trim(),
      phone: form.phone || null,
      email: form.email || null,
      birth_date: form.birth_date || null,
      country_id: form.country_id,
      city_id: form.city_id,
      source_id: form.source_id,
      first_clinic_id: form.first_clinic_id,
      coordinator_id: form.coordinator_id,
      rating: form.rating,
      blacklist: form.blacklist,
    }
    const res = patient
      ? await supabase().from('patients').update(payload).eq('id', patient.id).select('id').single()
      : await supabase().from('patients').insert(payload).select('id').single()
    setBusy(false)
    if (res.error) return setError(res.error.message)
    onSaved(res.data.id)
  }

  return (
    <Modal title={patient ? t.editPatient : t.newPatient} onClose={onClose} wide>
      <div className="grid grid-cols-3 gap-3">
        <Field label={t.fullName} className="col-span-3">
          <input className="input" autoFocus value={form.full_name} onChange={(e) => set({ full_name: e.target.value })} />
        </Field>
        <Field label={t.phone}><input className="input" value={form.phone ?? ''} onChange={(e) => set({ phone: e.target.value })} /></Field>
        <Field label={t.email}><input className="input" type="email" value={form.email ?? ''} onChange={(e) => set({ email: e.target.value })} /></Field>
        <Field label={t.birthDate}><input className="input" type="date" value={form.birth_date ?? ''} onChange={(e) => set({ birth_date: e.target.value })} /></Field>

        <Field label={t.country}>
          <LookupSelect items={list('country')} value={form.country_id} onChange={(v) => set({ country_id: v, city_id: null })} lang={lang} />
        </Field>
        <Field label={t.city}>
          <LookupSelect items={form.country_id ? list('city', form.country_id) : []} value={form.city_id} onChange={(v) => set({ city_id: v })} lang={lang} disabled={!form.country_id} />
        </Field>
        <Field label={t.source}>
          <LookupSelect items={list('source')} value={form.source_id} onChange={(v) => set({ source_id: v })} lang={lang} />
        </Field>

        <Field label={t.firstClinic}>
          <select className="input" value={form.first_clinic_id ?? ''} onChange={(e) => set({ first_clinic_id: e.target.value ? Number(e.target.value) : null })}>
            <option value="">—</option>
            {clinics.map((c) => <option key={c.id} value={c.id}>{c.company}</option>)}
          </select>
        </Field>
        <Field label={t.coordinator}>
          <select className="input" value={form.coordinator_id ?? ''} onChange={(e) => set({ coordinator_id: e.target.value || null })}>
            <option value="">—</option>
            {profiles.map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}
          </select>
        </Field>
        <Field label={t.rating}>
          <div className="pt-2"><Stars value={form.rating} onChange={(v) => set({ rating: v })} size={20} /></div>
        </Field>

        <label className="col-span-3 flex items-center gap-2 text-sm">
          <input type="checkbox" checked={form.blacklist} onChange={(e) => set({ blacklist: e.target.checked })} /> {t.blacklist}
        </label>
      </div>
      {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
      <div className="mt-5 flex justify-end gap-2">
        <button className="btn btn-ghost" onClick={onClose}>{t.cancel}</button>
        <button className="btn btn-primary" disabled={busy || !form.full_name.trim()} onClick={save}>{busy ? t.saving : t.save}</button>
      </div>
    </Modal>
  )
}
