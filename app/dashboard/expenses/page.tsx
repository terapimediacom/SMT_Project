'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ColumnDef } from '@tanstack/react-table'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { DataTable } from '@/components/DataTable'
import { Field, IdCell, LookupSelect, Modal, PageHeader, fmtDate } from '@/components/ui'
import { useLang } from '@/lib/i18n'
import { showName, useLookups } from '@/lib/lookups'
import { supabase } from '@/lib/supabase/client'
import { today } from '@/lib/finance'
import type { Expense } from '@/lib/types'
import { money, sumByCurrency } from '@/lib/visits'

async function fetchExpenses() {
  const { data } = await supabase().from('expenses').select('*').order('expense_date', { ascending: false }).order('id', { ascending: false })
  return (data ?? []) as Expense[]
}

type Form = {
  expense_type_id: number | null
  expense_date: string
  currency_id: number | null
  cost_total: string
  paid_total: string
  payment_method_id: number | null
  account_id: number | null
  notes: string
}

export default function ExpensesPage() {
  const { t, lang } = useLang()
  const { list, byId } = useLookups()
  const [rows, setRows] = useState<Expense[] | null>(null)
  const [type, setType] = useState<number | null>(null)
  const [month, setMonth] = useState('')
  const [search, setSearch] = useState('')
  const [editing, setEditing] = useState<Expense | 'new' | null>(null)
  const [form, setForm] = useState<Form | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const load = useCallback(async () => setRows(await fetchExpenses()), [])
  useEffect(() => {
    let alive = true
    fetchExpenses().then((d) => { if (alive) setRows(d) })
    return () => { alive = false }
  }, [])

  const data = useMemo(() => (rows ?? []).filter((r) =>
    (type == null || r.expense_type_id === type) && (!month || r.expense_date.startsWith(month))), [rows, type, month])

  const gbp = list('currency').find((c) => c.code === 'GBP')?.id ?? null

  function open(e: Expense | 'new') {
    setEditing(e)
    setError('')
    setForm(e === 'new'
      ? { expense_type_id: null, expense_date: today(), currency_id: gbp, cost_total: '', paid_total: '', payment_method_id: null, account_id: null, notes: '' }
      : {
          expense_type_id: e.expense_type_id, expense_date: e.expense_date, currency_id: e.currency_id,
          cost_total: String(e.cost_total), paid_total: String(e.paid_total),
          payment_method_id: e.payment_method_id, account_id: e.account_id, notes: e.notes ?? '',
        })
  }

  async function save() {
    if (!form || !form.expense_date) return
    setBusy(true); setError('')
    const payload = {
      expense_type_id: form.expense_type_id,
      expense_date: form.expense_date,
      currency_id: form.currency_id,
      cost_total: Number(form.cost_total) || 0,
      paid_total: Number(form.paid_total) || 0,
      payment_method_id: form.payment_method_id,
      account_id: form.account_id,
      notes: form.notes || null,
    }
    const res = editing === 'new'
      ? await supabase().from('expenses').insert(payload)
      : await supabase().from('expenses').update(payload).eq('id', (editing as Expense).id)
    setBusy(false)
    if (res.error) return setError(res.error.message)
    setEditing(null)
    load()
  }

  async function remove(e: Expense) {
    if (!confirm(t.confirmDelete)) return
    await supabase().from('expenses').delete().eq('id', e.id)
    load()
  }

  const columns = useMemo<ColumnDef<Expense, unknown>[]>(() => [
    { accessorKey: 'id', header: 'ID', cell: ({ row }) => <IdCell id={row.original.id} createdAt={row.original.created_at} /> },
    { accessorKey: 'expense_date', header: t.date, cell: ({ row }) => <span className="whitespace-nowrap">{fmtDate(row.original.expense_date)}</span> },
    { id: 'type', header: t.expenseType, accessorFn: (r) => showName(byId(r.expense_type_id), lang) },
    { id: 'cost', header: t.costTotal, accessorFn: (r) => r.cost_total, cell: ({ row }) => money(row.original.cost_total, byId(row.original.currency_id)) },
    { id: 'paid', header: t.paidTotal, accessorFn: (r) => r.paid_total, cell: ({ row }) => <span style={{ color: '#15803D' }}>{money(row.original.paid_total, byId(row.original.currency_id))}</span> },
    {
      id: 'left', header: t.leftTotal, accessorFn: (r) => r.left_total,
      cell: ({ row }) => <span className="font-medium" style={{ color: row.original.left_total > 0 ? '#C2410C' : '#9CA3AF' }}>{money(row.original.left_total, byId(row.original.currency_id))}</span>,
    },
    { id: 'account', header: t.account, accessorFn: (r) => `${showName(byId(r.account_id), lang)} ${showName(byId(r.payment_method_id), lang)}`,
      cell: ({ row }) => (
        <div className="text-xs">
          <p>{showName(byId(row.original.account_id), lang)}</p>
          <p style={{ color: 'var(--muted)' }}>{showName(byId(row.original.payment_method_id), lang)}</p>
        </div>
      ) },
    { id: 'notes', header: t.notes, accessorFn: (r) => r.notes ?? '', cell: ({ row }) => <span className="text-xs" style={{ color: '#6B7280' }}>{row.original.notes}</span> },
    {
      id: 'actions', header: '', enableSorting: false,
      cell: ({ row }) => (
        <div className="flex items-center gap-1">
          <button className="rounded p-1.5 hover:bg-gray-100" onClick={() => open(row.original)} title={t.edit}><Pencil size={15} color="#6B7280" /></button>
          <button className="rounded p-1.5 hover:bg-gray-100" onClick={() => remove(row.original)} title={t.delete}><Trash2 size={15} color="#DC2626" /></button>
        </div>
      ),
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
  ], [t, lang, byId])

  const totals = (pick: (e: Expense) => number) =>
    sumByCurrency(data, (e) => e.currency_id, pick).map((x) => money(x.total, byId(x.currencyId))).join(' · ') || '—'

  return (
    <div className="space-y-4">
      <PageHeader title={t.expenses}>
        <div className="w-52"><LookupSelect items={list('expense_type')} value={type} onChange={setType} lang={lang} placeholder={`${t.expenseType}: ${t.all}`} /></div>
        <input className="input !w-40" type="month" value={month} onChange={(e) => setMonth(e.target.value)} />
        <input className="input !w-48" placeholder={t.search} value={search} onChange={(e) => setSearch(e.target.value)} />
        <button className="btn btn-primary" onClick={() => open('new')}><Plus size={16} /> {t.newExpense}</button>
      </PageHeader>

      <div className="card grid grid-cols-3 gap-4 p-4 text-sm">
        <div><div className="label">{t.costTotal}</div><div className="font-semibold">{totals((e) => e.cost_total)}</div></div>
        <div><div className="label">{t.paidTotal}</div><div className="font-semibold" style={{ color: '#15803D' }}>{totals((e) => e.paid_total)}</div></div>
        <div><div className="label">{t.leftTotal}</div><div className="font-semibold" style={{ color: '#C2410C' }}>{totals((e) => e.left_total)}</div></div>
      </div>

      <DataTable data={data} columns={columns} globalFilter={search} emptyText={rows ? t.noData : t.loading} />

      {editing && form && (
        <Modal title={editing === 'new' ? t.newExpense : t.editExpense} onClose={() => setEditing(null)} wide>
          <div className="grid grid-cols-3 gap-3">
            <Field label={t.expenseType} className="col-span-2">
              <LookupSelect items={list('expense_type')} value={form.expense_type_id} onChange={(v) => setForm({ ...form, expense_type_id: v })} lang={lang} />
            </Field>
            <Field label={t.date}><input className="input" type="date" value={form.expense_date} onChange={(e) => setForm({ ...form, expense_date: e.target.value })} /></Field>
            <Field label={t.currency}><LookupSelect items={list('currency')} value={form.currency_id} onChange={(v) => setForm({ ...form, currency_id: v })} lang={lang} /></Field>
            <Field label={t.costTotal}>
              <input className="input" type="number" step="0.01" value={form.cost_total}
                onChange={(e) => setForm({ ...form, cost_total: e.target.value, paid_total: form.paid_total === form.cost_total ? e.target.value : form.paid_total })} />
            </Field>
            <Field label={t.paidTotal}><input className="input" type="number" step="0.01" value={form.paid_total} onChange={(e) => setForm({ ...form, paid_total: e.target.value })} /></Field>
            <Field label={t.paymentMethod}><LookupSelect items={list('payment_method')} value={form.payment_method_id} onChange={(v) => setForm({ ...form, payment_method_id: v })} lang={lang} /></Field>
            <Field label={t.account} className="col-span-2"><LookupSelect items={list('account')} value={form.account_id} onChange={(v) => setForm({ ...form, account_id: v })} lang={lang} /></Field>
            <Field label={t.notes} className="col-span-3"><input className="input" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></Field>
          </div>
          {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
          <div className="mt-5 flex justify-end gap-2">
            <button className="btn btn-ghost" onClick={() => setEditing(null)}>{t.cancel}</button>
            <button className="btn btn-primary" disabled={busy} onClick={save}>{busy ? t.saving : t.save}</button>
          </div>
        </Modal>
      )}
    </div>
  )
}
