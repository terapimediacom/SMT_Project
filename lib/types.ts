export type LookupType =
  | 'country' | 'city'
  | 'treatment_category' | 'treatment'
  | 'source' | 'currency' | 'stage'
  | 'payment_method' | 'account' | 'sector'
  | 'expense_type' | 'service' | 'position'

export type Lookup = {
  id: number
  type: LookupType
  parent_id: number | null
  code: string | null
  name_en: string
  name_tr: string | null
  sort_order: number
  is_active: boolean
  extra: { default_rate?: number; symbol?: string; [k: string]: unknown }
}

export type Profile = {
  id: string
  full_name: string | null
  role: 'admin' | 'coordinator' | 'agent'
}

export type Partner = {
  id: number
  company: string
  contact_name: string | null
  sector_id: number | null
  country_id: number | null
  city_id: number | null
  phone: string | null
  email: string | null
  website: string | null
  since: string | null
  rating: number | null
  notes: string | null
  is_active: boolean
  created_at: string
}

export type Patient = {
  id: number
  full_name: string
  phone: string | null
  email: string | null
  birth_date: string | null
  country_id: number | null
  city_id: number | null
  source_id: number | null
  first_clinic_id: number | null
  coordinator_id: string | null
  agent_id: string | null
  rating: number | null
  blacklist: boolean
  created_at: string
}

export type PatientNote = {
  id: number
  patient_id: number
  user_id: string | null
  body: string
  created_at: string
}

export type VisitStatus = 'planned' | 'confirmed' | 'done' | 'cancelled' | 'postponed'

export type VisitTreatment = {
  id: number
  visit_id: number
  treatment_id: number | null
  quantity: number
  currency_id: number | null
  offer_price: number | null
  real_price: number | null
  commission_rate: number
  commission_expected: number | null
  commission_real: number | null
  notes: string | null
  created_at: string
}

export type Visit = {
  id: number
  patient_id: number
  stage_id: number | null
  clinic_id: number | null
  planned_date: string | null
  confirmed_date: string | null
  completed_date: string | null
  status: VisitStatus
  gcal_event_id: string | null
  notes: string | null
  created_at: string
  visit_treatments?: VisitTreatment[]
}

export type CommissionPayment = {
  id: number
  partner_id: number
  patient_id: number
  visit_id: number | null
  currency_id: number
  amount: number
  paid_at: string | null
  period: string | null
  payment_method_id: number | null
  account_id: number | null
  is_migrated: boolean
  notes: string | null
  received_currency_id?: number | null
  received_amount?: number | null
  fx_rate?: number | null
  created_at: string
}

export type Expense = {
  id: number
  expense_type_id: number | null
  expense_date: string
  currency_id: number | null
  cost_total: number
  paid_total: number
  left_total: number
  payment_method_id: number | null
  account_id: number | null
  notes: string | null
  created_at: string
}

export type ExchangeRate = {
  id: number
  from_currency: number
  to_currency: number
  rate: number
  updated_at: string
}
