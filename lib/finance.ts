import { supabase } from '@/lib/supabase/client'
import type { CommissionPayment, Visit, VisitStatus } from '@/lib/types'
import { visitStart } from '@/lib/visits'

/**
 * Commission model (see TASLAK.md §6.4):
 * - planned / confirmed visit  → EXPECTED commission (offer price × rate) — future income
 * - done visit                 → EARNED commission (real price × rate; falls back to offer if real is missing → flagged)
 * - cancelled / postponed      → ignored
 * - payments are always tied to a visit, so every balance is per visit + currency.
 */

export type FinVisit = Pick<Visit, 'id' | 'patient_id' | 'clinic_id' | 'stage_id' | 'status' | 'planned_date' | 'confirmed_date' | 'completed_date'> & {
  patient: { id: number; full_name: string; country_id: number | null; city_id: number | null; source_id: number | null } | null
  visit_treatments: {
    treatment_id: number | null
    currency_id: number | null
    offer_price: number | null
    real_price: number | null
    commission_expected: number | null
    commission_real: number | null
  }[]
}

/** One row per visit + currency. */
export type Balance = {
  key: string
  visitId: number
  patientId: number
  patientName: string
  clinicId: number | null
  stageId: number | null
  status: VisitStatus
  currencyId: number
  month: string | null      // 'YYYY-MM' of completion (done) or start (planned/confirmed)
  price: number             // real price (done) or offer price (future)
  expected: number          // future commission (planned/confirmed)
  earned: number            // commission of done visits
  paid: number
  remaining: number         // earned − paid
  missingRealPrice: boolean // done but real price not entered → earned uses offer price
}

export async function fetchFinance(filter?: { patientId?: number }) {
  const sb = supabase()
  let vq = sb.from('visits').select(
    'id, patient_id, clinic_id, stage_id, status, planned_date, confirmed_date, completed_date, patient:patients(id, full_name, country_id, city_id, source_id), ' +
    'visit_treatments(treatment_id, currency_id, offer_price, real_price, commission_expected, commission_real)',
  )
  let pq = sb.from('commission_payments').select('*').order('paid_at', { ascending: false })
  if (filter?.patientId) {
    vq = vq.eq('patient_id', filter.patientId)
    pq = pq.eq('patient_id', filter.patientId)
  }
  const [v, p] = await Promise.all([vq, pq])
  return {
    visits: (v.data ?? []) as unknown as FinVisit[],
    payments: (p.data ?? []) as CommissionPayment[],
  }
}

export function buildBalances(visits: FinVisit[], payments: CommissionPayment[]): Balance[] {
  const map = new Map<string, Balance>()
  const get = (v: FinVisit, currencyId: number) => {
    const key = `${v.id}:${currencyId}`
    let b = map.get(key)
    if (!b) {
      const date = v.status === 'done' ? v.completed_date ?? visitStart(v) : visitStart(v)
      b = {
        key, visitId: v.id, patientId: v.patient_id, patientName: v.patient?.full_name ?? '',
        clinicId: v.clinic_id, stageId: v.stage_id, status: v.status, currencyId,
        month: date ? date.slice(0, 7) : null,
        price: 0, expected: 0, earned: 0, paid: 0, remaining: 0, missingRealPrice: false,
      }
      map.set(key, b)
    }
    return b
  }

  const byId = new Map(visits.map((v) => [v.id, v]))
  for (const v of visits) {
    if (v.status === 'cancelled' || v.status === 'postponed') continue
    for (const t of v.visit_treatments) {
      if (t.currency_id == null) continue
      const b = get(v, t.currency_id)
      if (v.status === 'done') {
        b.price += Number(t.real_price ?? t.offer_price ?? 0)
        b.earned += Number(t.commission_real ?? t.commission_expected ?? 0)
        if (t.real_price == null) b.missingRealPrice = true
      } else {
        b.price += Number(t.offer_price ?? 0)
        b.expected += Number(t.commission_expected ?? 0)
      }
    }
  }
  for (const p of payments) {
    const v = p.visit_id != null ? byId.get(p.visit_id) : undefined
    if (!v) continue
    get(v, p.currency_id).paid += Number(p.amount)
  }
  for (const b of map.values()) b.remaining = round2(b.earned - b.paid)
  return [...map.values()]
}

export type Totals = { expected: number; earned: number; paid: number; remaining: number; price: number }

/** Group balances by any key (currency, clinic+currency, patient+currency, month+currency …). */
export function groupBalances<K extends string>(rows: Balance[], key: (b: Balance) => K) {
  const m = new Map<K, Totals & { rows: Balance[] }>()
  for (const b of rows) {
    const k = key(b)
    const g = m.get(k) ?? { expected: 0, earned: 0, paid: 0, remaining: 0, price: 0, rows: [] }
    g.expected += b.expected
    g.earned += b.earned
    g.paid += b.paid
    g.remaining += b.remaining
    g.price += b.price
    g.rows.push(b)
    m.set(k, g)
  }
  return m
}

export function round2(n: number) {
  return Math.round(n * 100) / 100
}

export function today(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
