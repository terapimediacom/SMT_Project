'use client'

import { useMemo, useState } from 'react'
import { Check, Pencil, Plus, Trash2, X } from 'lucide-react'
import { PageHeader } from '@/components/ui'
import { ExchangeRates } from '@/components/ExchangeRates'
import { GoogleCalendarAdmin } from '@/components/GoogleCalendarAdmin'
import { useLang } from '@/lib/i18n'
import { useMe } from '@/lib/me'
import { showName, useLookups } from '@/lib/lookups'
import { supabase } from '@/lib/supabase/client'
import type { Lookup, LookupType } from '@/lib/types'

type TypeDef = { type: LookupType; label: string; parent?: LookupType; rate?: boolean; currency?: boolean }

const TYPES: TypeDef[] = [
  { type: 'country', label: 'Countries' },
  { type: 'city', label: 'Cities', parent: 'country' },
  { type: 'treatment_category', label: 'Treatment Categories' },
  { type: 'treatment', label: 'Treatments', parent: 'treatment_category' },
  { type: 'source', label: 'Sources', rate: true },
  { type: 'stage', label: 'Stages', rate: true },
  { type: 'currency', label: 'Currencies', currency: true },
  { type: 'payment_method', label: 'Payment Methods' },
  { type: 'account', label: 'Accounts (Where)' },
  { type: 'sector', label: 'Sectors' },
  { type: 'expense_type', label: 'Expense Types' },
  { type: 'service', label: 'Services' },
  { type: 'position', label: 'Positions' },
]

type Draft = {
  name_en: string
  name_tr: string
  parent_id: number | null
  sort_order: string
  code: string
  default_rate: string
  symbol: string
}

const emptyDraft = (parent_id: number | null = null): Draft => ({
  name_en: '', name_tr: '', parent_id, sort_order: '', code: '', default_rate: '', symbol: '',
})

function toDraft(l: Lookup): Draft {
  return {
    name_en: l.name_en,
    name_tr: l.name_tr ?? '',
    parent_id: l.parent_id,
    sort_order: String(l.sort_order ?? ''),
    code: l.code ?? '',
    default_rate: l.extra?.default_rate != null ? String(l.extra.default_rate) : '',
    symbol: l.extra?.symbol ?? '',
  }
}

export default function AdminPage() {
  const me = useMe()
  if (me.ready && !me.isAdmin) return <AdminsOnly />
  return <AdminInner />
}

function AdminsOnly() {
  const { t } = useLang()
  return <div className="card p-10 text-center text-sm" style={{ color: 'var(--muted)' }}>{t.adminsOnly}</div>
}

function AdminInner() {
  const { t, lang } = useLang()
  const { lookups, reload, loading } = useLookups()
  const [active, setActive] = useState<TypeDef>(TYPES[0])
  const [showRates, setShowRates] = useState(false)
  const [showGcal, setShowGcal] = useState(false)
  const [parentFilter, setParentFilter] = useState<number | null>(null)
  const [draft, setDraft] = useState<Draft>(emptyDraft())
  const [editId, setEditId] = useState<number | null>(null)
  const [editDraft, setEditDraft] = useState<Draft>(emptyDraft())
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const parents = useMemo(
    () => (active.parent ? lookups.filter((l) => l.type === active.parent) : []),
    [lookups, active],
  )
  const parentName = (id: number | null) => showName(parents.find((p) => p.id === id), lang)

  const rows = useMemo(
    () => lookups
      .filter((l) => l.type === active.type && (parentFilter == null || l.parent_id === parentFilter))
      .sort((a, b) =>
        (active.parent ? parentName(a.parent_id).localeCompare(parentName(b.parent_id)) : 0)
        || a.sort_order - b.sort_order || a.name_en.localeCompare(b.name_en)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lookups, active, parentFilter, parents],
  )

  function selectType(td: TypeDef) {
    setShowRates(false)
    setShowGcal(false)
    setActive(td)
    setParentFilter(null)
    setDraft(emptyDraft())
    setEditId(null)
    setError('')
  }

  function payload(d: Draft) {
    const extra: Record<string, unknown> = {}
    if (active.rate && d.default_rate !== '') extra.default_rate = Number(d.default_rate)
    if (active.currency && d.symbol) extra.symbol = d.symbol
    return {
      type: active.type,
      name_en: d.name_en.trim(),
      name_tr: d.name_tr.trim() || null,
      parent_id: active.parent ? d.parent_id : null,
      sort_order: d.sort_order === '' ? (rows.length + 1) * 10 : Number(d.sort_order),
      code: d.code.trim() || null,
      extra,
    }
  }

  async function add() {
    if (!draft.name_en.trim()) return
    if (active.parent && !draft.parent_id) return setError(`${t.parent}?`)
    setBusy(true); setError('')
    const { error } = await supabase().from('lookups').insert(payload(draft))
    setBusy(false)
    if (error) return setError(error.message)
    setDraft(emptyDraft(draft.parent_id))
    reload()
  }

  async function saveEdit(id: number) {
    setBusy(true); setError('')
    const { error } = await supabase().from('lookups').update(payload(editDraft)).eq('id', id)
    setBusy(false)
    if (error) return setError(error.message)
    setEditId(null)
    reload()
  }

  async function toggleActive(l: Lookup) {
    await supabase().from('lookups').update({ is_active: !l.is_active }).eq('id', l.id)
    reload()
  }

  async function remove(l: Lookup) {
    if (!confirm(`${t.confirmDelete}\n\n${l.name_en}`)) return
    const { error } = await supabase().from('lookups').delete().eq('id', l.id)
    if (error) return setError(error.code === '23503' ? t.deleteBlocked : error.message)
    reload()
  }

  const inputs = (d: Draft, set: (d: Draft) => void) => (
    <>
      {active.parent && (
        <select className="input !w-44" value={d.parent_id ?? ''} onChange={(e) => set({ ...d, parent_id: e.target.value ? Number(e.target.value) : null })}>
          <option value="">{t.parent}…</option>
          {parents.map((p) => <option key={p.id} value={p.id}>{showName(p, lang)}</option>)}
        </select>
      )}
      <input className="input flex-1" style={{ minWidth: 0 }} placeholder={t.nameEn} value={d.name_en} onChange={(e) => set({ ...d, name_en: e.target.value })} />
      <input className="input flex-1" style={{ minWidth: 0 }} placeholder={t.nameTr} value={d.name_tr} onChange={(e) => set({ ...d, name_tr: e.target.value })} />
      {active.currency && (
        <>
          <input className="input !w-20" placeholder={t.code} value={d.code} onChange={(e) => set({ ...d, code: e.target.value.toUpperCase() })} />
          <input className="input !w-20" placeholder={t.symbol} value={d.symbol} onChange={(e) => set({ ...d, symbol: e.target.value })} />
        </>
      )}
      {active.rate && (
        <input className="input !w-28" type="number" step="0.5" placeholder="%" title={t.defaultRate} value={d.default_rate} onChange={(e) => set({ ...d, default_rate: e.target.value })} />
      )}
      <input className="input !w-20" type="number" placeholder={t.sortOrder} value={d.sort_order} onChange={(e) => set({ ...d, sort_order: e.target.value })} />
    </>
  )

  return (
    <div>
      <PageHeader title={`${t.admin} — ${t.lookups}`} />
      <div className="flex gap-5">
        <div className="card w-52 shrink-0 self-start p-2">
          {TYPES.map((td) => (
            <button
              key={td.type}
              onClick={() => selectType(td)}
              className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm"
              style={!showRates && !showGcal && active.type === td.type ? { background: '#F0FDFA', color: 'var(--brand)', fontWeight: 600 } : { color: '#4B5563' }}
            >
              {t.lookupTypes[td.type] ?? td.label}
              <span className="text-xs" style={{ color: 'var(--muted)' }}>{lookups.filter((l) => l.type === td.type).length}</span>
            </button>
          ))}
          <div className="my-1 border-t" style={{ borderColor: 'var(--border)' }} />
          <button
            onClick={() => { setShowRates(true); setShowGcal(false) }}
            className="flex w-full items-center rounded-lg px-3 py-2 text-left text-sm"
            style={showRates ? { background: '#F0FDFA', color: 'var(--brand)', fontWeight: 600 } : { color: '#4B5563' }}
          >
            {t.exchangeRates}
          </button>
          <button
            onClick={() => { setShowGcal(true); setShowRates(false) }}
            className="flex w-full items-center rounded-lg px-3 py-2 text-left text-sm"
            style={showGcal ? { background: '#F0FDFA', color: 'var(--brand)', fontWeight: 600 } : { color: '#4B5563' }}
          >
            {t.googleCalendar}
          </button>
        </div>

        {showGcal ? <div className="min-w-0 flex-1"><GoogleCalendarAdmin /></div> : showRates ? <div className="min-w-0 flex-1"><ExchangeRates /></div> : (
        <div className="min-w-0 flex-1 space-y-3">
          <div className="card flex flex-wrap items-center gap-2 p-3">
            {inputs(draft, setDraft)}
            <button className="btn btn-primary" disabled={busy || !draft.name_en.trim()} onClick={add}><Plus size={16} /> {t.add}</button>
          </div>
          {error && <p className="text-sm text-red-600">{error}</p>}

          {active.parent && (
            <div className="flex items-center gap-2 text-sm">
              <span style={{ color: '#6B7280' }}>{t.parent}:</span>
              <select className="input !w-56" value={parentFilter ?? ''} onChange={(e) => setParentFilter(e.target.value ? Number(e.target.value) : null)}>
                <option value="">{t.all}</option>
                {parents.map((p) => <option key={p.id} value={p.id}>{showName(p, lang)}</option>)}
              </select>
            </div>
          )}

          <div className="card overflow-hidden">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-xs font-semibold uppercase" style={{ borderColor: 'var(--border)', background: 'var(--page-tint)', color: 'var(--tint-text)' }}>
                  {active.parent && <th className="px-3 py-2.5">{t.parent}</th>}
                  <th className="px-3 py-2.5">{t.nameEn}</th>
                  <th className="px-3 py-2.5">{t.nameTr}</th>
                  {active.currency && <th className="px-3 py-2.5">{t.code} / {t.symbol}</th>}
                  {active.rate && <th className="px-3 py-2.5">{t.defaultRate}</th>}
                  <th className="px-3 py-2.5">{t.sortOrder}</th>
                  <th className="px-3 py-2.5">{t.status}</th>
                  <th className="px-3 py-2.5 w-24" />
                </tr>
              </thead>
              <tbody>
                {loading && <tr><td colSpan={8} className="px-3 py-8 text-center" style={{ color: 'var(--muted)' }}>{t.loading}</td></tr>}
                {!loading && rows.length === 0 && <tr><td colSpan={8} className="px-3 py-8 text-center" style={{ color: 'var(--muted)' }}>{t.noData}</td></tr>}
                {rows.map((l) => editId === l.id ? (
                  <tr key={l.id} className="border-b" style={{ borderColor: 'var(--border)' }}>
                    <td colSpan={7} className="px-3 py-2"><div className="flex flex-wrap gap-2">{inputs(editDraft, setEditDraft)}</div></td>
                    <td className="px-3 py-2">
                      <div className="flex gap-1">
                        <button className="rounded p-1.5 hover:bg-gray-100" onClick={() => saveEdit(l.id)} disabled={busy} title={t.save}><Check size={16} color="var(--brand)" /></button>
                        <button className="rounded p-1.5 hover:bg-gray-100" onClick={() => setEditId(null)} title={t.cancel}><X size={16} /></button>
                      </div>
                    </td>
                  </tr>
                ) : (
                  <tr key={l.id} className="border-b last:border-0 hover:bg-gray-50" style={{ borderColor: 'var(--border)', opacity: l.is_active ? 1 : 0.5 }}>
                    {active.parent && <td className="px-3 py-2" style={{ color: '#6B7280' }}>{parentName(l.parent_id)}</td>}
                    <td className="px-3 py-2 font-medium">{l.name_en}</td>
                    <td className="px-3 py-2">{l.name_tr}</td>
                    {active.currency && <td className="px-3 py-2">{l.code} {l.extra?.symbol && <span style={{ color: 'var(--muted)' }}>({l.extra.symbol})</span>}</td>}
                    {active.rate && <td className="px-3 py-2">{l.extra?.default_rate != null ? `${l.extra.default_rate}%` : '—'}</td>}
                    <td className="px-3 py-2" style={{ color: 'var(--muted)' }}>{l.sort_order}</td>
                    <td className="px-3 py-2">
                      <button onClick={() => toggleActive(l)} className="rounded-full px-2 py-0.5 text-xs" style={l.is_active ? { background: '#DCFCE7', color: '#166534' } : { background: '#F3F4F6', color: '#6B7280' }}>
                        {l.is_active ? t.active : t.inactive}
                      </button>
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex gap-1">
                        <button className="rounded p-1.5 hover:bg-gray-100" onClick={() => { setEditId(l.id); setEditDraft(toDraft(l)) }} title={t.edit}><Pencil size={15} color="#6B7280" /></button>
                        <button className="rounded p-1.5 hover:bg-gray-100" onClick={() => remove(l)} title={t.delete}><Trash2 size={15} color="#DC2626" /></button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        )}
      </div>
    </div>
  )
}
