'use client'

import { Info, Star, X } from 'lucide-react'
import type { ReactNode } from 'react'
import type { Lookup } from '@/lib/types'
import { showName } from '@/lib/lookups'
import type { Lang } from '@/lib/i18n'

export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/30 p-4 pt-16" onMouseDown={onClose}>
      <div className={`card w-full ${wide ? 'max-w-3xl' : 'max-w-lg'} shadow-xl`} onMouseDown={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b px-5 py-3" style={{ borderColor: 'var(--border)' }}>
          <h2 className="font-semibold">{title}</h2>
          <button onClick={onClose} className="rounded p-1 hover:bg-gray-100" aria-label="Close"><X size={18} /></button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  )
}

/** 0–5 star rating; read-only when onChange is omitted. */
export function Stars({ value, onChange, size = 14 }: { value: number | null; onChange?: (v: number) => void; size?: number }) {
  const v = value ?? 0
  return (
    <div className="flex items-center gap-0.5">
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          disabled={!onChange}
          onClick={() => onChange?.(n === v ? 0 : n)}
          className={onChange ? 'cursor-pointer' : 'cursor-default'}
          aria-label={`${n} star`}
        >
          <Star size={size} fill={n <= v ? '#F59E0B' : 'none'} color={n <= v ? '#F59E0B' : '#D1D5DB'} />
        </button>
      ))}
    </div>
  )
}

export function Field({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <div className={className}>
      <label className="label">{label}</label>
      {children}
    </div>
  )
}

/** <select> over a lookup list; value is the lookup id (or ''). */
export function LookupSelect({ items, value, onChange, lang, placeholder = '—', disabled }: {
  items: Lookup[]; value: number | null; onChange: (id: number | null) => void; lang: Lang; placeholder?: string; disabled?: boolean
}) {
  return (
    <select className="input" value={value ?? ''} disabled={disabled} onChange={(e) => onChange(e.target.value ? Number(e.target.value) : null)}>
      <option value="">{placeholder}</option>
      {items.map((i) => <option key={i.id} value={i.id}>{showName(i, lang)}</option>)}
    </select>
  )
}

/** White header bar: title (+ optional controls right next to it on the left) and actions on the right. */
export function PageHeader({ title, left, children }: { title: string; left?: ReactNode; children?: ReactNode }) {
  return (
    <div className="card mb-3 flex flex-wrap items-center justify-between gap-3 px-4 py-3">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="whitespace-nowrap text-lg font-bold">{title}</h1>
        {left}
      </div>
      <div className="flex flex-wrap items-center gap-2">{children}</div>
    </div>
  )
}

/** ID cell with created_at tooltip (Bondlio pattern). */
export function IdCell({ id, createdAt }: { id: number; createdAt?: string | null }) {
  return (
    <div className="relative group">
      <span className="text-xs font-mono cursor-default" style={{ color: 'var(--muted)' }}>#{id}</span>
      {createdAt && (
        <div className="absolute left-0 top-6 z-10 px-2 py-1 rounded-lg shadow-lg text-xs whitespace-nowrap invisible group-hover:visible" style={{ background: '#1F2937', color: '#fff' }}>
          {new Date(createdAt).toLocaleDateString('en-GB')}, {new Date(createdAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}
          <div className="absolute top-[-4px] left-3 w-2 h-2 rotate-45" style={{ background: '#1F2937' }} />
        </div>
      )}
    </div>
  )
}

export function ComingSoon({ title, text }: { title: string; text: string }) {
  return (
    <div>
      <PageHeader title={title} />
      <div className="card p-10 text-center text-sm" style={{ color: 'var(--muted)' }}>{text}</div>
    </div>
  )
}

export function ageFrom(birthDate: string | null): number | null {
  if (!birthDate) return null
  const b = new Date(birthDate)
  const now = new Date()
  let age = now.getFullYear() - b.getFullYear()
  if (now.getMonth() < b.getMonth() || (now.getMonth() === b.getMonth() && now.getDate() < b.getDate())) age--
  return age
}

export function fmtDate(d: string | null | undefined): string {
  return d ? new Date(d).toLocaleDateString('en-GB') : ''
}

/** "i" icon that shows the notes on hover (Bondlio pattern). Renders a placeholder when empty so columns stay aligned. */
export function NotesTip({ notes }: { notes: string | null | undefined }) {
  if (!notes?.trim()) return <span className="inline-block w-[27px]" />
  return (
    <div className="relative group inline-flex">
      <span className="rounded p-1.5 cursor-default hover:bg-gray-100"><Info size={15} color="var(--brand)" /></span>
      <div
        className="absolute right-0 top-8 z-20 w-64 rounded-lg px-3 py-2 text-xs whitespace-pre-wrap shadow-lg invisible group-hover:visible"
        style={{ background: '#1F2937', color: '#fff' }}
      >
        {notes}
        <div className="absolute top-[-4px] right-3 h-2 w-2 rotate-45" style={{ background: '#1F2937' }} />
      </div>
    </div>
  )
}
