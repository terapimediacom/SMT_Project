'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { AlertTriangle, Plus, Trash2 } from 'lucide-react'
import { FinanceCards } from '@/components/FinanceCards'
import { PaymentForm } from '@/components/PaymentForm'
import { NotesTip, fmtDate } from '@/components/ui'
import { useLang } from '@/lib/i18n'
import { showName, useLookups } from '@/lib/lookups'
import { supabase } from '@/lib/supabase/client'
import { buildBalances, fetchFinance } from '@/lib/finance'
import type { CommissionPayment, Patient } from '@/lib/types'
import { money } from '@/lib/visits'

/** Patient detail → Commission: what this patient's visits earned, what clinics paid, what is left. */
export function CommissionTab({ patient }: { patient: Patient }) {
  const { t, lang } = useLang()
  const { byId, partners } = useLookups()
  const [data, setData] = useState<Awaited<ReturnType<typeof fetchFinance>> | null>(null)
  const [paying, setPaying] = useState(false)

  const load = useCallback(async () => setData(await fetchFinance({ patientId: patient.id })), [patient.id])
  useEffect(() => {
    let alive = true
    fetchFinance({ patientId: patient.id }).then((d) => { if (alive) setData(d) })
    return () => { alive = false }
  }, [patient.id])

  const balances = useMemo(() => (data ? buildBalances(data.visits, data.payments) : []), [data])

  if (!data) return <p className="text-sm" style={{ color: 'var(--muted)' }}>{t.loading}</p>

  const clinicName = (id: number | null) => partners.find((p) => p.id === id)?.company ?? '—'
  const firstOpen = balances.find((b) => b.remaining > 0.004)
  const num = 'px-3 py-2 text-right whitespace-nowrap'
  const th = 'px-3 py-2 text-left text-xs font-semibold uppercase'

  async function deletePayment(p: CommissionPayment) {
    if (!confirm(t.confirmDelete)) return
    await supabase().from('commission_payments').delete().eq('id', p.id)
    load()
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-xs" style={{ color: 'var(--muted)' }}>{t.futureNote}</p>
        <button className="btn btn-primary" onClick={() => setPaying(true)}><Plus size={16} /> {t.recordPayment}</button>
      </div>

      <FinanceCards balances={balances} />

      {balances.length > 0 && (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="border-b" style={{ borderColor: 'var(--border)', background: 'var(--page-tint)', color: 'var(--tint-text)' }}>
              <th className={th}>{t.visit}</th><th className={th}>{t.clinic}</th>
              <th className={`${th} text-right`}>{t.price}</th><th className={`${th} text-right`}>{t.expected}</th>
              <th className={`${th} text-right`}>{t.earned}</th><th className={`${th} text-right`}>{t.paid}</th>
              <th className={`${th} text-right`}>{t.remaining}</th>
            </tr></thead>
            <tbody>
              {[...balances].sort((a, b) => (a.month ?? '').localeCompare(b.month ?? '')).map((b) => {
                const c = byId(b.currencyId)
                return (
                  <tr key={b.key} className="border-b last:border-0" style={{ borderColor: 'var(--border)' }}>
                    <td className="px-3 py-2">
                      {showName(byId(b.stageId), lang)} <span className="text-xs" style={{ color: 'var(--muted)' }}>· {b.month} · {t.statusLabels[b.status]}</span>
                      {b.missingRealPrice && <span title={t.missingRealPrice}><AlertTriangle size={12} className="ml-1 inline" color="#D97706" /></span>}
                    </td>
                    <td className="px-3 py-2">{clinicName(b.clinicId)}</td>
                    <td className={num}>{money(b.price, c)}</td>
                    <td className={num} style={{ color: '#9CA3AF' }}>{b.expected ? money(b.expected, c) : ''}</td>
                    <td className={num}>{b.earned ? money(b.earned, c) : ''}</td>
                    <td className={num} style={{ color: '#15803D' }}>{b.paid ? money(b.paid, c) : ''}</td>
                    <td className={`${num} font-semibold`} style={{ color: b.remaining > 0 ? '#C2410C' : undefined }}>{money(b.remaining, c)}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      <div>
        <h3 className="mb-2 text-sm font-semibold">{t.payments}</h3>
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <tbody>
              {data.payments.length === 0 && <tr><td className="px-3 py-6 text-center" style={{ color: 'var(--muted)' }}>{t.noPayments}</td></tr>}
              {data.payments.map((p) => (
                <tr key={p.id} className="border-b last:border-0" style={{ borderColor: 'var(--border)' }}>
                  <td className="px-3 py-2 whitespace-nowrap">{fmtDate(p.paid_at)} {p.is_migrated && <span className="text-xs" style={{ color: 'var(--muted)' }}>({t.migrated})</span>}</td>
                  <td className="px-3 py-2">{clinicName(p.partner_id)}</td>
                  <td className="px-3 py-2 text-xs" style={{ color: '#6B7280' }}>{showName(byId(data.visits.find((v) => v.id === p.visit_id)?.stage_id), lang)}</td>
                  <td className={`${num} font-medium`}>{money(p.amount, byId(p.currency_id))}</td>
                  <td className="px-3 py-2">{showName(byId(p.payment_method_id), lang)}</td>
                  <td className="px-3 py-2">{showName(byId(p.account_id), lang)}</td>
                  <td className="px-3 py-2">
                    <div className="flex items-center justify-end">
                      <NotesTip notes={p.notes} />
                      <button className="rounded p-1.5 hover:bg-gray-100" onClick={() => deletePayment(p)} title={t.delete}><Trash2 size={14} color="#DC2626" /></button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {paying && (
        <PaymentForm
          balances={balances}
          initial={{ patientId: patient.id, clinicId: firstOpen?.clinicId ?? patient.first_clinic_id, currencyId: firstOpen?.currencyId }}
          onClose={() => setPaying(false)}
          onSaved={() => { setPaying(false); load() }}
        />
      )}
    </div>
  )
}
