'use client'

import { useMemo, useState } from 'react'
import { AlertTriangle } from 'lucide-react'
import { Field, LookupSelect, Modal } from '@/components/ui'
import { useLang } from '@/lib/i18n'
import { showName, useLookups } from '@/lib/lookups'
import { useFx } from '@/lib/fx'
import { supabase } from '@/lib/supabase/client'
import { type Balance, round2, today } from '@/lib/finance'
import type { CommissionPayment } from '@/lib/types'
import { money } from '@/lib/visits'

const fmtRate = (v: number) => v.toLocaleString('en-GB', { minimumFractionDigits: 4, maximumFractionDigits: 4 })

/**
 * Record what a clinic paid, split visit by visit (clinics pay monthly but skip some patients,
 * so every payment row is tied to a patient's visit).
 * A debt can be settled in another currency (GBP debt paid in EUR at that day's rate, or the
 * other way round): the rows stay in the debt currency, and what came in is stored beside them.
 */
export function PaymentForm({ balances, initial, onClose, onSaved }: {
  balances: Balance[]
  initial?: { clinicId?: number | null; currencyId?: number | null; patientId?: number; keys?: string[] }
  onClose: () => void
  onSaved: () => void
}) {
  const { t, lang } = useLang()
  const { list, byId, clinics } = useLookups()
  const fx = useFx()
  const [clinicId, setClinicId] = useState<number | null>(initial?.clinicId ?? null)
  const [currencyId, setCurrencyId] = useState<number | null>(initial?.currencyId ?? null)
  const [paidAt, setPaidAt] = useState(today())
  const [period, setPeriod] = useState(today().slice(0, 7))
  const [methodId, setMethodId] = useState<number | null>(null)
  const [accountId, setAccountId] = useState<number | null>(null)
  const [notes, setNotes] = useState('')
  const [amounts, setAmounts] = useState<Record<string, string>>(() =>
    Object.fromEntries(balances.filter((b) => initial?.keys?.includes(b.key)).map((b) => [b.key, String(b.remaining)])))
  const [foreign, setForeign] = useState(false)
  const [recCurId, setRecCurId] = useState<number | null>(null)
  const [recAmount, setRecAmount] = useState('')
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

  // Received in another currency: default rate = today's TCMB cross rate (debt units per received unit).
  const otherCurrencies = list('currency').filter((c) => c.id !== currencyId)
  const recCur = byId(recCurId ?? otherCurrencies[0]?.id ?? null)
  const tcmbRate = foreign && recCur ? fx.rate(recCur.id, currencyId) : null
  const received = Number(recAmount) || 0
  const suggested = tcmbRate && total ? round2(total / tcmbRate) : null
  const appliedRate = received && total ? total / received : null

  const fillAll = () => setAmounts(Object.fromEntries(rows.map((r) => [r.key, String(r.remaining)])))

  async function save() {
    const items = rows
      .map((r) => ({ r, amount: Number(amounts[r.key]) || 0 }))
      .filter((x) => x.amount !== 0)
    if (!items.length || !clinicId || !currencyId) return
    if (foreign && (!recCur || !received)) return setError(t.receivedAmount)
    setBusy(true); setError('')
    // Split the received amount over the rows in proportion; the last row takes the rounding rest.
    let restReceived = received
    const payload = items.map(({ r, amount }, i) => {
      let rec: number | null = null
      if (foreign) {
        rec = i === items.length - 1 ? round2(restReceived) : round2(received * amount / total)
        restReceived -= rec
      }
      return {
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
        ...(foreign ? { received_currency_id: recCur!.id, received_amount: rec, fx_rate: appliedRate } : {}),
      }
    })
    const { error } = await supabase().from('commission_payments').insert(payload)
    setBusy(false)
    if (error) return setError(error.message)
    onSaved()
  }

  return (
    <Modal title={t.recordPayment} onClose={onClose} wide>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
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

              {/* ---- paid in another currency ---- */}
              <label className="mt-3 flex items-center gap-2 text-sm font-medium">
                <input type="checkbox" checked={foreign} onChange={(e) => setForeign(e.target.checked)} /> {t.receivedOther}
              </label>
              {foreign && (
                <div className="mt-2 rounded-lg p-3" style={{ background: 'var(--page-tint)' }}>
                  <p className="mb-2 text-xs" style={{ color: '#6B7280' }}>{t.receivedHint}</p>
                  <div className="grid grid-cols-2 gap-3">
                    <Field label={t.receivedCurrency}>
                      <LookupSelect items={otherCurrencies} value={recCur?.id ?? null} onChange={setRecCurId} lang={lang} />
                    </Field>
                    <Field label={`${t.receivedAmount}${recCur ? ` (${showName(recCur, lang)})` : ''}`}>
                      <input className="input text-right" type="number" step="0.01" value={recAmount}
                        placeholder={suggested != null ? String(suggested) : ''} onChange={(e) => setRecAmount(e.target.value)} />
                    </Field>
                  </div>
                  <div className="mt-2 space-y-0.5 text-xs" style={{ color: '#4B5563' }}>
                    {tcmbRate != null && recCur && (
                      <p>
                        {t.tcmbToday}: 1 {recCur.code} = {fmtRate(tcmbRate)} {cur?.code}
                        {suggested != null && <> → {money(suggested, recCur)} <button className="font-semibold underline" style={{ color: 'var(--brand)' }} onClick={() => setRecAmount(String(suggested))}>{t.useThis}</button></>}
                      </p>
                    )}
                    {appliedRate != null && recCur && <p className="font-semibold">{t.appliedRate}: 1 {recCur.code} = {fmtRate(appliedRate)} {cur?.code}</p>}
                    {received > 0 && <p>{t.takenOffDebt}: {money(total, cur)} ← {money(received, recCur)}</p>}
                  </div>
                </div>
              )}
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
        <button className="btn btn-primary" disabled={busy || total === 0 || (foreign && !received)} onClick={save}>{busy ? t.saving : t.save}</button>
      </div>
    </Modal>
  )
}

/** Edit one saved payment row (amount, date, method, notes, received currency). */
export function PaymentEditForm({ payment, onClose, onSaved }: { payment: CommissionPayment; onClose: () => void; onSaved: () => void }) {
  const { t, lang } = useLang()
  const { list, byId } = useLookups()
  const [amount, setAmount] = useState(String(payment.amount))
  const [paidAt, setPaidAt] = useState(payment.paid_at ?? '')
  const [period, setPeriod] = useState(payment.period ?? '')
  const [methodId, setMethodId] = useState(payment.payment_method_id)
  const [accountId, setAccountId] = useState(payment.account_id)
  const [notes, setNotes] = useState(payment.notes ?? '')
  const [recCurId, setRecCurId] = useState<number | null>(payment.received_currency_id ?? null)
  const [recAmount, setRecAmount] = useState(payment.received_amount != null ? String(payment.received_amount) : '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const cur = byId(payment.currency_id)

  async function save() {
    const a = Number(amount)
    if (!a) return
    const rec = Number(recAmount) || null
    setBusy(true); setError('')
    const { error } = await supabase().from('commission_payments').update({
      amount: a,
      paid_at: paidAt || null,
      period: period || null,
      payment_method_id: methodId,
      account_id: accountId,
      notes: notes.trim() || null,
      received_currency_id: rec ? recCurId : null,
      received_amount: rec && recCurId ? rec : null,
      fx_rate: rec && recCurId ? a / rec : null,
    }).eq('id', payment.id)
    setBusy(false)
    if (error) return setError(error.message)
    onSaved()
  }

  return (
    <Modal title={t.editPayment} onClose={onClose}>
      <div className="grid grid-cols-2 gap-3">
        <Field label={`${t.amount} (${showName(cur, lang)})`}>
          <input className="input text-right" type="number" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} />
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
        <div />
        <Field label={t.receivedCurrency}>
          <LookupSelect items={list('currency').filter((c) => c.id !== payment.currency_id)} value={recCurId} onChange={setRecCurId} lang={lang} />
        </Field>
        <Field label={t.receivedAmount}>
          <input className="input text-right" type="number" step="0.01" value={recAmount} disabled={!recCurId} onChange={(e) => setRecAmount(e.target.value)} />
        </Field>
      </div>
      <Field label={t.notes} className="mt-3">
        <textarea className="input" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
      </Field>
      {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
      <div className="mt-5 flex justify-end gap-2">
        <button className="btn btn-ghost" onClick={onClose}>{t.cancel}</button>
        <button className="btn btn-primary" disabled={busy || !Number(amount)} onClick={save}>{busy ? t.saving : t.save}</button>
      </div>
    </Modal>
  )
}

/** "€115.00 ← £100.00" style suffix for payments settled in another currency. */
export function receivedNote(p: CommissionPayment, byId: (id: number | null) => ReturnType<ReturnType<typeof useLookups>['byId']>) {
  if (p.received_currency_id == null || p.received_amount == null) return null
  return `${money(Number(p.received_amount), byId(p.received_currency_id))}${p.fx_rate ? ` @ ${fmtRate(Number(p.fx_rate))}` : ''}`
}
