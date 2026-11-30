'use client'

import { useMemo, useState } from 'react'
import type { ColumnDef } from '@tanstack/react-table'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { DataTable } from '@/components/DataTable'
import { Field, IdCell, LookupSelect, Modal, NotesTip, PageHeader, Stars, fmtDate } from '@/components/ui'
import { useLang } from '@/lib/i18n'
import { showName, useLookups } from '@/lib/lookups'
import { supabase } from '@/lib/supabase/client'
import type { Partner } from '@/lib/types'

type Form = Omit<Partner, 'id' | 'created_at'>

const emptyForm: Form = {
  company: '', contact_name: '', sector_id: null, country_id: null, city_id: null,
  phone: '', email: '', website: '', since: null, rating: 0, notes: '', is_active: true,
}

export default function PartnersPage() {
  const { t, lang } = useLang()
  const { partners, list, byId, reload } = useLookups()
  const [search, setSearch] = useState('')
  const [sector, setSector] = useState<number | null>(null)
  const [editing, setEditing] = useState<Partner | 'new' | null>(null)
  const [form, setForm] = useState<Form>(emptyForm)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const data = useMemo(() => partners.filter((p) => sector == null || p.sector_id === sector), [partners, sector])

  function open(p: Partner | 'new') {
    setEditing(p)
    setError('')
    if (p === 'new') return setForm(emptyForm)
    // id / created_at must not be sent back: id is an identity column and can't be updated.
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { id, created_at, ...rest } = p
    setForm({ ...emptyForm, ...rest })
  }

  async function save() {
    if (!form.company.trim()) return
    setBusy(true); setError('')
    const payload = { ...form, company: form.company.trim(), since: form.since || null }
    const res = editing === 'new'
      ? await supabase().from('partners').insert(payload)
      : await supabase().from('partners').update(payload).eq('id', (editing as Partner).id)
    setBusy(false)
    if (res.error) return setError(res.error.message)
    setEditing(null)
    reload()
  }

  async function remove(p: Partner) {
    if (!confirm(`${t.confirmDelete}\n\n${p.company}`)) return
    const { error } = await supabase().from('partners').delete().eq('id', p.id)
    if (error) return alert(error.code === '23503' ? t.deleteBlocked : error.message)
    reload()
  }

  const columns = useMemo<ColumnDef<Partner, unknown>[]>(() => [
    { accessorKey: 'id', header: 'ID', cell: ({ row }) => <IdCell id={row.original.id} createdAt={row.original.created_at} /> },
    {
      accessorKey: 'company', header: t.company,
      cell: ({ row }) => (
        <div style={{ opacity: row.original.is_active ? 1 : 0.5 }}>
          <p className="font-medium">{row.original.company}</p>
          <p className="text-xs" style={{ color: 'var(--muted)' }}>{row.original.contact_name}</p>
        </div>
      ),
    },
    { id: 'sector', header: t.sector, accessorFn: (r) => showName(byId(r.sector_id), lang) },
    {
      id: 'location', header: `${t.city} / ${t.country}`,
      accessorFn: (r) => `${showName(byId(r.city_id), lang)} ${showName(byId(r.country_id), lang)}`,
      cell: ({ row }) => (
        <div>
          <p>{showName(byId(row.original.city_id), lang)}</p>
          <p className="text-xs" style={{ color: 'var(--muted)' }}>{showName(byId(row.original.country_id), lang)}</p>
        </div>
      ),
    },
    {
      id: 'contact', header: t.phone, accessorFn: (r) => `${r.phone ?? ''} ${r.email ?? ''} ${r.website ?? ''}`,
      cell: ({ row }) => (
        <div className="text-xs">
          <p>{row.original.phone}</p>
          <p style={{ color: 'var(--muted)' }}>{row.original.email}</p>
          <p style={{ color: 'var(--muted)' }}>{row.original.website}</p>
        </div>
      ),
    },
    { accessorKey: 'since', header: t.since, cell: ({ row }) => fmtDate(row.original.since) },
    { accessorKey: 'rating', header: t.rating, cell: ({ row }) => <Stars value={row.original.rating} /> },
    {
      id: 'actions', header: '', enableSorting: false,
      cell: ({ row }) => (
        <div className="flex items-center gap-1">
          <NotesTip notes={row.original.notes} />
          <button className="rounded p-1.5 hover:bg-gray-100" onClick={() => open(row.original)} title={t.edit}><Pencil size={15} color="#6B7280" /></button>
          <button className="rounded p-1.5 hover:bg-gray-100" onClick={() => remove(row.original)} title={t.delete}><Trash2 size={15} color="#DC2626" /></button>
        </div>
      ),
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
  ], [t, lang, byId])

  return (
    <div>
      <PageHeader title={t.partners}>
        <div className="w-48"><LookupSelect items={list('sector')} value={sector} onChange={setSector} lang={lang} placeholder={`${t.sector}: ${t.all}`} /></div>
        <input className="input !w-56" placeholder={t.search} value={search} onChange={(e) => setSearch(e.target.value)} />
        <button className="btn btn-primary" onClick={() => open('new')}><Plus size={16} /> {t.newPartner}</button>
      </PageHeader>

      <DataTable data={data} columns={columns} globalFilter={search} emptyText={t.noData} />

      {editing && (
        <Modal title={editing === 'new' ? t.newPartner : t.editPartner} onClose={() => setEditing(null)} wide>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t.company}><input className="input" value={form.company} onChange={(e) => setForm({ ...form, company: e.target.value })} /></Field>
            <Field label={t.contactName}><input className="input" value={form.contact_name ?? ''} onChange={(e) => setForm({ ...form, contact_name: e.target.value })} /></Field>
            <Field label={t.sector}><LookupSelect items={list('sector')} value={form.sector_id} onChange={(v) => setForm({ ...form, sector_id: v })} lang={lang} /></Field>
            <Field label={t.since}><input className="input" type="date" value={form.since ?? ''} onChange={(e) => setForm({ ...form, since: e.target.value })} /></Field>
            <Field label={t.country}><LookupSelect items={list('country')} value={form.country_id} onChange={(v) => setForm({ ...form, country_id: v, city_id: null })} lang={lang} /></Field>
            <Field label={t.city}><LookupSelect items={form.country_id ? list('city', form.country_id) : []} value={form.city_id} onChange={(v) => setForm({ ...form, city_id: v })} lang={lang} disabled={!form.country_id} /></Field>
            <Field label={t.phone}><input className="input" value={form.phone ?? ''} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></Field>
            <Field label={t.email}><input className="input" type="email" value={form.email ?? ''} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
            <Field label={t.website}><input className="input" value={form.website ?? ''} onChange={(e) => setForm({ ...form, website: e.target.value })} /></Field>
            <Field label={t.rating}><div className="pt-2"><Stars value={form.rating} onChange={(v) => setForm({ ...form, rating: v })} size={20} /></div></Field>
            <Field label={t.notes} className="col-span-2"><textarea className="input" rows={3} value={form.notes ?? ''} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></Field>
            <label className="col-span-2 flex items-center gap-2 text-sm">
              <input type="checkbox" checked={form.is_active} onChange={(e) => setForm({ ...form, is_active: e.target.checked })} /> {t.active}
            </label>
          </div>
          {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
          <div className="mt-5 flex justify-end gap-2">
            <button className="btn btn-ghost" onClick={() => setEditing(null)}>{t.cancel}</button>
            <button className="btn btn-primary" disabled={busy || !form.company.trim()} onClick={save}>{busy ? t.saving : t.save}</button>
          </div>
        </Modal>
      )}
    </div>
  )
}
