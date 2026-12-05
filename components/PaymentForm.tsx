'use client'

import { useMemo, useState } from 'react'
import { AlertTriangle } from 'lucide-react'
import { Field, LookupSelect, Modal } from '@/components/ui'
import { useLang } from '@/lib/i18n'
import { showName, useLookups } from '@/lib/lookups'
import { supabase } from '@/lib/supabase/client'
import { type Balance, round2, today } from '@/lib/finance'
import { money } from '@/lib/visits'

/**
 * Record what a clinic paid, split visit by visit (clinics pay monthly but skip some patients,
 * so every payment row is tied to a patient's visit).
 */
export function PaymentForm({ balances, initial, onClose, onSaved }: {
  balances: Balance[]
  initial?: { clinicId?: number | null; currencyId?: number | null; patientId?: number }
  onClose: () => void
  onSaved: () => void
}) {
  const { t, lang } = useLang()
  const { list, byId, clinics } = useLookups()
  const [clinicId, setClinicId] = useState<number | null>(initial?.clinicId ?? null)
  const [currencyId, setCurrencyId] = useState<number | null>(initial?.currencyId ?? null)
  const [paidAt, setPaidAt] = useState(today())
  const [period, setPeriod] = useState(today().slice(0, 7))
  const [methodId, setMethodId] = useState<number | null>(null)
  const [accountId, setAccountId] = useState<number | null>(null)
  const [notes, setNotes] = useState('')
  const [amounts, setAmounts] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const onlyPatient = initial?.patientId
  const rows = useMemo(() => balances
    .filter((b) => b.clinicId === clinicId && b.currencyId === currencyId && b.remaining > 0.004)
    .filter((b) => onlyPatient == null || b.patientId === onlyPatient)
    .sort((a, b) => (a.month ?? '').localeCompare(b.month ?? '') || a.patientName.localeCompare(b.patientName)),
  [balances, clinicId, currencyId, onlyPatient])

  const cur = byId(currencyId)
  const total = round2(Object.entries(amounts)
    .filter(([k]) => rows.some((r) => r.key === k))
    .reduce((s, [, v]) => s + (Number(v) || 0), 0))

  const fillAll = () => setAmounts(Object.fromEntries(rows.map((r) => [r.key, String(r.remaining)])))

  async function save() {
    const items = rows
      .map((r) => ({ r, amount: Number(amounts[r.key]) || 0 }))
      .filter((x) => x.amount !== 0)
    if (!items.length || !clinicId || !currencyId) return
    setBusy(true); setError('')
    const { error } = await supabase().from('commission_payments').insert(items.map(({ r, amount }) => ({
      partner_id: clinicId,
      patient_id: r.patientId,
      visit_id: r.visitId,
      currency_id: currencyId,
      amount,
      paid_at: paidAt || null,
      period: period || null,
      payment_method_id: methodId,
      account_id: accountId,
      notes: notes || null,
    })))
    setBusy(false)
    if (error) return setError(error.message)
    onSaved()
  }

  return (
    <Modal title={t.recordPayment} onClose={onClose} wide>
      <div className="grid grid-cols-3 gap-3">
        <Field label={t.clinic}>
          <select className="input" value={clinicId ?? ''} onChange={(e) => { setClinicId(e.target.value ? Number(e.target.value) : null); setAmounts({}) }}>
            <option value="">—</option>
            {clinics.map((c) => <option key={c.id} value={c.id}>{c.company}</option>)}
          </select>
        </Field>
        <Field label={t.currency}>
          <LookupSelect items={list('currency')} value={currencyId} onChange={(v) => { setCurrencyId(v); setAmounts({}) }} lang={lang} />
        </Field>
        <Field label={t.paidAt}>
          <input className="input" type="date" value={paidAt} onChange={(e) => { setPaidAt(e.target.value); if (e.target.value) setPeriod(e.target.value.slice(0, 7)) }} />
        </Field>
        <Field label={t.period}>
          <input className="input" type="month" value={period} onChange={(e) => setPeriod(e.target.value)} />
        </Field>
        <Field label={t.paymentMethod}>
          <LookupSelect items={list('payment_method')} value={methodId} onChange={setMethodId} lang={lang} />
        </Field>
        <Field label={t.account}>
          <LookupSelect items={list('account')} value={accountId} onChange={setAccountId} lang={lang} />
        </Field>
      </div>

      {clinicId && currencyId && (
        <div className="mt-4">
          {rows.length === 0 ? (
            <p className="rounded-lg p-4 text-center text-sm" style={{ background: 'var(--page-tint)', color: 'var(--muted)' }}>{t.noOpenItems}</p>
          ) : (
            <>
              <div className="mb-2 flex justify-end">
                <button className="text-sm font-medium" style={{ color: 'var(--brand)' }} onClick={fillAll}>{t.fillAll}</button>
              </div>
              <div className="max-h-80 overflow-y-auto rounded-lg border" style={{ borderColor: 'var(--border)' }}>
                <table className="w-full text-sm">
                  <thead className="sticky top-0" style={{ background: 'var(--page-tint)' }}>
                    <tr className="text-left text-xs uppercase" style={{ color: '#6B7280' }}>
                      <th className="px-3 py-2 font-medium">{t.patients}</th>
                      <th className="px-2 py-2 font-medium">{t.visit}</th>
                      <th className="px-2 py-2 text-right font-medium">{t.earned}</th>
                      <th className="px-2 py-2 text-right font-medium">{t.paid}</th>
                      <th className="px-2 py-2 text-right font-medium">{t.remaining}</th>
                      <th className="w-32 px-3 py-2 font-medium">{t.amount}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr key={r.key} className="border-t" style={{ borderColor: 'var(--border)' }}>
                        <td className="px-3 py-1.5">{r.patientName}</td>
                        <td className="px-2 py-1.5 text-xs" style={{ color: '#6B7280' }}>
                          {showName(byId(r.stageId), lang)} · {r.month}
                          {r.missingRealPrice && <span title={t.missingRealPrice}><AlertTriangle size={12} className="ml-1 inline" color="#D97706" /></span>}
                        </td>
                        <td className="px-2 py-1.5 text-right">{money(r.earned, cur)}</td>
                        <td className="px-2 py-1.5 text-right" style={{ color: '#6B7280' }}>{money(r.paid, cur)}</td>
                        <td className="px-2 py-1.5 text-right font-medium">{money(r.remaining, cur)}</td>
                        <td className="px-3 py-1.5">
                          <input
                            className="input !py-1 text-right"
                            type="number"
                            step="0.01"
                            value={amounts[r.key] ?? ''}
                            onChange={(e) => setAmounts((a) => ({ ...a, [r.key]: e.target.value }))}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="mt-2 text-right text-sm">{t.total}: <span className="font-semibold">{money(total, cur)}</span></div>
            </>
          )}
        </div>
      )}

      <Field label={t.notes} className="mt-3">
        <input className="input" value={notes} onChange={(e) => setNotes(e.target.value)} />
      </Field>

      {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
      <div className="mt-5 flex justify-end gap-2">
        <button className="btn btn-ghost" onClick={onClose}>{t.cancel}</button>
        <button className="btn btn-primary" disabled={busy || total === 0} onClick={save}>{busy ? t.saving : t.save}</button>
      </div>
    </Modal>
  )
}
