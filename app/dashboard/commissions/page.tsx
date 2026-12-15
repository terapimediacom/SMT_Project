'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { AlertTriangle, HandCoins, Pencil, Plus, Trash2 } from 'lucide-react'
import { FinanceCards } from '@/components/FinanceCards'
import { PaymentEditForm, PaymentForm, receivedNote } from '@/components/PaymentForm'
import { LookupSelect, NotesTip, PageHeader, fmtDate } from '@/components/ui'
import { useLang } from '@/lib/i18n'
import { showName, useLookups } from '@/lib/lookups'
import { supabase } from '@/lib/supabase/client'
import { type Balance, buildBalances, fetchFinance, groupBalances } from '@/lib/finance'
import type { CommissionPayment } from '@/lib/types'
import { money } from '@/lib/visits'

type Tab = 'clinic' | 'patient' | 'monthly' | 'payments'

export default function CommissionsPage() {
  const { t, lang } = useLang()
  const { byId, partners, clinics, list } = useLookups()
  const [data, setData] = useState<Awaited<ReturnType<typeof fetchFinance>> | null>(null)
  const [tab, setTab] = useState<Tab>('patient')
  const [clinic, setClinic] = useState<number | null>(null)
  const [currency, setCurrency] = useState<number | null>(null)
  const [onlyOpen, setOnlyOpen] = useState(true)
  const [payModal, setPayModal] = useState<{ clinicId?: number | null; currencyId?: number | null; keys?: string[] } | null>(null)
  const [editPay, setEditPay] = useState<CommissionPayment | null>(null)
  const [picked, setPicked] = useState<Set<string>>(new Set())

  const load = useCallback(async () => setData(await fetchFinance()), [])
  useEffect(() => {
    let alive = true
    fetchFinance().then((d) => { if (alive) setData(d) })
    return () => { alive = false }
  }, [])

  const balances = useMemo(() => (data ? buildBalances(data.visits, data.payments) : []), [data])
  const filtered = useMemo(() => balances.filter((b) =>
    (clinic == null || b.clinicId === clinic) && (currency == null || b.currencyId === currency)), [balances, clinic, currency])

  const clinicName = (id: number | null) => partners.find((p) => p.id === id)?.company ?? '—'
  const cur = (id: number | null) => byId(id)

  async function deletePayment(p: CommissionPayment) {
    if (!confirm(t.confirmDelete)) return
    await supabase().from('commission_payments').delete().eq('id', p.id)
    load()
  }

  // Ticked unpaid rows → one payment (needs a single clinic + currency).
  const pickedRows = balances.filter((b) => picked.has(b.key))
  const pickedOk = pickedRows.length > 0 && new Set(pickedRows.map((b) => `${b.clinicId}:${b.currencyId}`)).size === 1
  const pickedTotal = pickedRows.reduce((s, b) => s + b.remaining, 0)
  const toggle = (k: string) => setPicked((p) => { const n = new Set(p); if (n.has(k)) n.delete(k); else n.add(k); return n })

  const tabs: { key: Tab; label: string }[] = [
    { key: 'patient', label: t.unpaidCommissions },
    { key: 'clinic', label: t.byClinic },
    { key: 'monthly', label: t.monthly },
    { key: 'payments', label: t.payments },
  ]

  const th = 'px-3 py-2.5 text-left text-xs font-semibold uppercase'
  const num = 'px-3 py-2 text-right whitespace-nowrap'

  return (
    <div className="space-y-5">
      <PageHeader title={t.commissions}>
        <select className="input !w-52" value={clinic ?? ''} onChange={(e) => setClinic(e.target.value ? Number(e.target.value) : null)}>
          <option value="">{t.clinic}: {t.all}</option>
          {clinics.map((c) => <option key={c.id} value={c.id}>{c.company}</option>)}
        </select>
        <div className="w-36"><LookupSelect items={list('currency')} value={currency} onChange={setCurrency} lang={lang} placeholder={`${t.currency}: ${t.all}`} /></div>
        <button className="btn btn-primary" onClick={() => setPayModal({ clinicId: clinic, currencyId: currency })}><Plus size={16} /> {t.recordPayment}</button>
      </PageHeader>

      {!data ? <p className="text-sm" style={{ color: 'var(--muted)' }}>{t.loading}</p> : (
        <>
          <FinanceCards balances={filtered} />
          <p className="text-xs" style={{ color: 'var(--muted)' }}>{t.futureNote}</p>

          <div className="flex gap-1 border-b" style={{ borderColor: 'var(--border)' }}>
            {tabs.map((tb) => (
              <button key={tb.key} onClick={() => setTab(tb.key)} className="-mb-px border-b-2 px-4 py-2 text-sm"
                style={tab === tb.key ? { borderColor: 'var(--brand)', color: 'var(--brand)', fontWeight: 600 } : { borderColor: 'transparent', color: '#6B7280' }}>
                {tb.label}
              </button>
            ))}
          </div>

          {/* ---------------- by clinic ---------------- */}
          {tab === 'clinic' && (
            <div className="card overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr className="border-b" style={{ borderColor: 'var(--border)', background: 'var(--page-tint)', color: 'var(--tint-text)' }}>
                  <th className={th}>{t.clinic}</th><th className={th}>{t.currency}</th>
                  <th className={`${th} text-right`}>{t.price}</th><th className={`${th} text-right`}>{t.expected}</th>
                  <th className={`${th} text-right`}>{t.earned}</th><th className={`${th} text-right`}>{t.collected}</th>
                  <th className={`${th} text-right`}>{t.toBeCollected}</th><th className="w-32" />
                </tr></thead>
                <tbody>
                  {[...groupBalances(filtered, (b) => `${b.clinicId}:${b.currencyId}`).entries()]
                    .sort((a, b) => b[1].remaining - a[1].remaining)
                    .map(([k, g]) => {
                      const [cid, curId] = k.split(':').map((x) => (x === 'null' ? null : Number(x)))
                      const c = cur(curId)
                      return (
                        <tr key={k} className="border-b last:border-0" style={{ borderColor: 'var(--border)' }}>
                          <td className="px-3 py-2 font-medium">{clinicName(cid)}</td>
                          <td className="px-3 py-2">{showName(c, lang)}</td>
                          <td className={num}>{money(g.price, c)}</td>
                          <td className={num} style={{ color: '#9CA3AF' }}>{money(g.expected, c)}</td>
                          <td className={num}>{money(g.earned, c)}</td>
                          <td className={num} style={{ color: '#15803D' }}>{money(g.paid, c)}</td>
                          <td className={`${num} font-semibold`} style={{ color: g.remaining > 0 ? '#C2410C' : undefined }}>{money(g.remaining, c)}</td>
                          <td className="px-3 py-2 text-right">
                            {g.remaining > 0 && cid != null && (
                              <button className="text-xs font-medium" style={{ color: 'var(--brand)' }} onClick={() => setPayModal({ clinicId: cid, currencyId: curId })}>{t.recordPayment}</button>
                            )}
                          </td>
                        </tr>
                      )
                    })}
                </tbody>
              </table>
            </div>
          )}

          {/* ---------------- by patient (visit) ---------------- */}
          {tab === 'patient' && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-3">
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={onlyOpen} onChange={(e) => setOnlyOpen(e.target.checked)} /> {t.onlyOpen}</label>
                {picked.size > 0 && (
                  <div className="ml-auto flex items-center gap-3 rounded-lg px-3 py-1.5 text-sm" style={{ background: '#FFF7ED' }}>
                    <span><b>{picked.size}</b> {t.selected}{pickedOk && <> · <b>{money(pickedTotal, cur(pickedRows[0].currencyId))}</b></>}</span>
                    {!pickedOk && <span className="text-xs" style={{ color: '#C2410C' }}>{t.oneClinicCurrency}</span>}
                    <button className="btn btn-primary !py-1 text-xs" disabled={!pickedOk}
                      onClick={() => setPayModal({ clinicId: pickedRows[0].clinicId, currencyId: pickedRows[0].currencyId, keys: [...picked] })}>
                      <HandCoins size={14} /> {t.collectSelected}
                    </button>
                    <button className="text-xs" style={{ color: '#6B7280' }} onClick={() => setPicked(new Set())}>✕</button>
                  </div>
                )}
              </div>
              <div className="card overflow-x-auto">
                <table className="w-full text-sm">
                  <thead><tr className="border-b" style={{ borderColor: 'var(--border)', background: 'var(--page-tint)', color: 'var(--tint-text)' }}>
                    <th className="w-8 pl-3" /><th className={th}>{t.patients}</th><th className={th}>{t.visit}</th><th className={th}>{t.clinic}</th>
                    <th className={`${th} text-right`}>{t.price}</th><th className={`${th} text-right`}>{t.expected}</th>
                    <th className={`${th} text-right`}>{t.earned}</th><th className={`${th} text-right`}>{t.paid}</th>
                    <th className={`${th} text-right`}>{t.remaining}</th>
                  </tr></thead>
                  <tbody>
                    {filtered
                      .filter((b) => !onlyOpen || Math.abs(b.remaining) > 0.004)
                      .sort((a, b) => (b.month ?? '').localeCompare(a.month ?? '') || a.patientName.localeCompare(b.patientName))
                      .map((b: Balance) => {
                        const c = cur(b.currencyId)
                        return (
                          <tr key={b.key} className="border-b last:border-0" style={{ borderColor: 'var(--border)', background: picked.has(b.key) ? '#FFF7ED' : undefined }}>
                            <td className="pl-3">
                              {b.remaining > 0.004 && b.clinicId != null && <input type="checkbox" className="h-4 w-4 cursor-pointer" checked={picked.has(b.key)} onChange={() => toggle(b.key)} />}
                            </td>
                            <td className="px-3 py-2"><Link href={`/dashboard/patients/${b.patientId}?tab=commission`} className="font-medium hover:underline" style={{ color: 'var(--brand)' }}>{b.patientName}</Link></td>
                            <td className="px-3 py-2 text-xs" style={{ color: '#6B7280' }}>
                              {showName(byId(b.stageId), lang)} · {b.month} · {t.statusLabels[b.status]}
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
            </div>
          )}

          {/* ---------------- monthly (like the sheet's Financial Status) ---------------- */}
          {tab === 'monthly' && (
            <div className="card overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr className="border-b" style={{ borderColor: 'var(--border)', background: 'var(--page-tint)', color: 'var(--tint-text)' }}>
                  <th className={th}>{t.monthCol}</th><th className={th}>{t.currency}</th>
                  <th className={`${th} text-right`}>{t.price}</th><th className={`${th} text-right`}>{t.expected}</th>
                  <th className={`${th} text-right`}>{t.earned}</th><th className={`${th} text-right`}>{t.paid}</th>
                  <th className={`${th} text-right`}>{t.remaining}</th>
                </tr></thead>
                <tbody>
                  {[...groupBalances(filtered, (b) => `${b.month ?? '—'}|${b.currencyId}`).entries()]
                    .sort((a, b) => b[0].localeCompare(a[0]))
                    .map(([k, g]) => {
                      const [m, curId] = k.split('|')
                      const c = cur(Number(curId))
                      return (
                        <tr key={k} className="border-b last:border-0" style={{ borderColor: 'var(--border)' }}>
                          <td className="px-3 py-2 font-medium">{m}</td>
                          <td className="px-3 py-2">{showName(c, lang)}</td>
                          <td className={num}>{money(g.price, c)}</td>
                          <td className={num} style={{ color: '#9CA3AF' }}>{money(g.expected, c)}</td>
                          <td className={num}>{money(g.earned, c)}</td>
                          <td className={num} style={{ color: '#15803D' }}>{money(g.paid, c)}</td>
                          <td className={`${num} font-semibold`} style={{ color: g.remaining > 0 ? '#C2410C' : undefined }}>{money(g.remaining, c)}</td>
                        </tr>
                      )
                    })}
                </tbody>
              </table>
            </div>
          )}

          {/* ---------------- payments ---------------- */}
          {tab === 'payments' && (
            <div className="card overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr className="border-b" style={{ borderColor: 'var(--border)', background: 'var(--page-tint)', color: 'var(--tint-text)' }}>
                  <th className={th}>{t.paidAt}</th><th className={th}>{t.period}</th><th className={th}>{t.clinic}</th>
                  <th className={th}>{t.patients}</th><th className={`${th} text-right`}>{t.amount}</th>
                  <th className={th}>{t.paymentMethod}</th><th className={th}>{t.account}</th><th className="w-28" />
                </tr></thead>
                <tbody>
                  {data.payments
                    .filter((p) => (clinic == null || p.partner_id === clinic) && (currency == null || p.currency_id === currency))
                    .map((p) => {
                      const patient = data.visits.find((v) => v.patient_id === p.patient_id)?.patient
                      return (
                        <tr key={p.id} className="border-b last:border-0" style={{ borderColor: 'var(--border)' }}>
                          <td className="px-3 py-2 whitespace-nowrap">{fmtDate(p.paid_at)} {p.is_migrated && <span className="text-xs" style={{ color: 'var(--muted)' }}>({t.migrated})</span>}</td>
                          <td className="px-3 py-2">{p.period}</td>
                          <td className="px-3 py-2">{clinicName(p.partner_id)}</td>
                          <td className="px-3 py-2">{patient?.full_name ?? `#${p.patient_id}`}</td>
                          <td className={`${num} font-medium`}>
                            {money(p.amount, cur(p.currency_id))}
                            {receivedNote(p, byId) && <p className="text-[11px] font-normal" style={{ color: '#6B7280' }}>← {receivedNote(p, byId)}</p>}
                          </td>
                          <td className="px-3 py-2">{showName(byId(p.payment_method_id), lang)}</td>
                          <td className="px-3 py-2">{showName(byId(p.account_id), lang)}</td>
                          <td className="px-3 py-2">
                            <div className="flex items-center justify-end">
                              <NotesTip notes={p.notes} />
                              <button className="rounded p-1.5 hover:bg-gray-100" onClick={() => setEditPay(p)} title={t.edit}><Pencil size={14} color="#6B7280" /></button>
                              <button className="rounded p-1.5 hover:bg-gray-100" onClick={() => deletePayment(p)} title={t.delete}><Trash2 size={14} color="#DC2626" /></button>
                            </div>
                          </td>
                        </tr>
                      )
                    })}
                  {data.payments.length === 0 && <tr><td colSpan={8} className="px-3 py-8 text-center" style={{ color: 'var(--muted)' }}>{t.noPayments}</td></tr>}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {payModal && (
        <PaymentForm
          balances={balances}
          initial={payModal}
          onClose={() => setPayModal(null)}
          onSaved={() => { setPayModal(null); setPicked(new Set()); load() }}
        />
      )}
      {editPay && <PaymentEditForm payment={editPay} onClose={() => setEditPay(null)} onSaved={() => { setEditPay(null); load() }} />}
    </div>
  )
}
