'use client'

import { useEffect, useMemo, useState } from 'react'
import { CalendarCheck, Link2, RefreshCw, Upload } from 'lucide-react'
import { fmtDate } from '@/components/ui'
import { useLang } from '@/lib/i18n'
import { supabase } from '@/lib/supabase/client'
import { gcal } from '@/lib/gcal-client'
import { STATUS_COLORS, visitStart } from '@/lib/visits'
import type { VisitStatus } from '@/lib/types'

type GEvt = { id: string; summary: string; colorId: string | null; start: string; visitId: string | null }
type V = {
  id: number; patient_id: number; status: VisitStatus; planned_date: string | null; confirmed_date: string | null
  gcal_event_id: string | null; patient: { full_name: string } | null
}

const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[łŁ]/g, 'l').toLowerCase().replace(/\s+/g, ' ').trim()
const days = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) / 86400000
// Google colours used in the old calendar: Tangerine = planned, Grape = confirmed
const GCOLOR: Record<string, { label: string; hex: string }> = {
  '6': { label: 'Tangerine', hex: '#F4511E' }, '3': { label: 'Grape', hex: '#8E24AA' }, '5': { label: 'Banana', hex: '#F6BF26' },
  '8': { label: 'Graphite', hex: '#616161' }, '9': { label: 'Blueberry', hex: '#3F51B5' }, '10': { label: 'Basil', hex: '#0B8043' },
  '11': { label: 'Tomato', hex: '#D50000' }, '1': { label: 'Lavender', hex: '#7986CB' }, '2': { label: 'Sage', hex: '#33B679' },
  '4': { label: 'Flamingo', hex: '#E67C73' }, '7': { label: 'Peacock', hex: '#039BE5' },
}

function isoDay(offset: number) {
  const d = new Date(); d.setDate(d.getDate() + offset)
  return d.toISOString().slice(0, 10)
}

/** Admin → Google Calendar: connection status, link old events to visits, push visits that have no event yet. */
export function GoogleCalendarAdmin() {
  const { t } = useLang()
  const [configured, setConfigured] = useState<boolean | null>(null)
  const [from, setFrom] = useState(isoDay(-60))
  const [to, setTo] = useState(isoDay(365))
  const [events, setEvents] = useState<GEvt[] | null>(null)
  const [visits, setVisits] = useState<V[]>([])
  const [chosen, setChosen] = useState<Record<string, number | ''>>({})
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')

  useEffect(() => {
    let alive = true
    gcal<{ configured: boolean }>({ action: 'status' }).then((r) => { if (alive) setConfigured(!!r.data.configured) })
    return () => { alive = false }
  }, [])

  async function load() {
    setBusy(true); setMsg('')
    const [r, v] = await Promise.all([
      gcal<{ events?: GEvt[]; error?: string }>({ action: 'list', from, to }),
      supabase().from('visits').select('id, patient_id, status, planned_date, confirmed_date, gcal_event_id, patient:patients(full_name)'),
    ])
    setBusy(false)
    if (!r.ok) return setMsg(r.data.error ?? `Error ${r.status}`)
    const vs = (v.data ?? []) as unknown as V[]
    setVisits(vs)
    setEvents(r.data.events ?? [])
    // suggest: same patient name in the title, date within 7 days, visit not linked yet
    const linked = new Set(vs.map((x) => x.gcal_event_id).filter(Boolean))
    const pick: Record<string, number | ''> = {}
    for (const e of r.data.events ?? []) {
      if (linked.has(e.id) || e.visitId) continue
      const title = fold(e.summary)
      const best = vs
        .filter((x) => !x.gcal_event_id && x.patient && title.includes(fold(x.patient.full_name)) && visitStart(x))
        .map((x) => ({ x, d: days(visitStart(x)!, e.start) }))
        .filter((c) => c.d <= 7)
        .sort((a, b) => a.d - b.d)[0]
      pick[e.id] = best ? best.x.id : ''
    }
    setChosen(pick)
  }

  const linkedIds = useMemo(() => new Set(visits.map((v) => v.gcal_event_id).filter(Boolean)), [visits])
  const toLink = Object.entries(chosen).filter(([, v]) => v !== '') as [string, number][]

  async function linkAll() {
    if (!toLink.length) return
    setBusy(true); setMsg('')
    const r = await gcal<{ linked?: number; error?: string }>({ action: 'link', links: toLink.map(([eventId, visitId]) => ({ eventId, visitId })) })
    setBusy(false)
    setMsg(r.ok ? `✓ ${r.data.linked} ${t.gcalLinked}` : (r.data.error ?? `Error ${r.status}`))
    if (r.ok) load()
  }

  async function pushAll() {
    if (!confirm(t.gcalPushConfirm)) return
    setBusy(true); setMsg('')
    const r = await gcal<{ created?: number; error?: string }>({ action: 'pushAll' })
    setBusy(false)
    setMsg(r.ok ? `✓ ${r.data.created} ${t.gcalCreated}` : (r.data.error ?? `Error ${r.status}`))
  }

  if (configured === null) return <p className="text-sm" style={{ color: 'var(--muted)' }}>{t.loading}</p>
  if (!configured) {
    return (
      <div className="card p-5 text-sm">
        <p className="font-semibold">{t.gcalNotConfigured}</p>
        <p className="mt-1" style={{ color: '#6B7280' }}>{t.gcalNotConfiguredHint}</p>
        <code className="mt-3 block rounded bg-gray-50 p-3 text-xs">GOOGLE_SERVICE_ACCOUNT_EMAIL<br />GOOGLE_PRIVATE_KEY<br />GOOGLE_CALENDAR_ID</code>
      </div>
    )
  }

  const visitLabel = (v: V) => `${v.patient?.full_name ?? '#' + v.patient_id} · ${fmtDate(visitStart(v))} · ${t.statusLabels[v.status]}`

  return (
    <div className="space-y-3">
      <div className="card flex items-center gap-2 p-3 text-sm" style={{ color: '#15803D' }}>
        <CalendarCheck size={16} /> {t.gcalConnected}
      </div>
      <p className="text-xs" style={{ color: 'var(--muted)' }}>{t.gcalHelp}</p>

      <div className="card flex flex-wrap items-center gap-2 p-3">
        <input className="input !w-40" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        <span>→</span>
        <input className="input !w-40" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        <button className="btn btn-ghost" disabled={busy} onClick={load}><RefreshCw size={15} /> {t.gcalLoad}</button>
        <button className="btn btn-primary" disabled={busy || !toLink.length} onClick={linkAll}><Link2 size={15} /> {t.gcalLink} ({toLink.length})</button>
        <div className="flex-1" />
        <button className="btn btn-ghost" disabled={busy} onClick={pushAll}><Upload size={15} /> {t.gcalPush}</button>
      </div>
      {msg && <p className="text-sm">{msg}</p>}

      {events && (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-xs font-semibold uppercase" style={{ borderColor: 'var(--border)', background: 'var(--page-tint)', color: 'var(--tint-text)' }}>
                <th className="px-3 py-2.5">{t.date}</th>
                <th className="px-3 py-2.5">{t.gcalEvent}</th>
                <th className="px-3 py-2.5">{t.visit}</th>
              </tr>
            </thead>
            <tbody>
              {events.length === 0 && <tr><td colSpan={3} className="px-3 py-8 text-center" style={{ color: 'var(--muted)' }}>{t.noData}</td></tr>}
              {events.map((e) => {
                const c = e.colorId ? GCOLOR[e.colorId] : null
                const already = linkedIds.has(e.id) || !!e.visitId
                const linkedVisit = visits.find((v) => v.gcal_event_id === e.id)
                return (
                  <tr key={e.id} className="border-b last:border-0" style={{ borderColor: 'var(--border)' }}>
                    <td className="px-3 py-2 whitespace-nowrap">{fmtDate(e.start)}</td>
                    <td className="px-3 py-2">
                      <span className="inline-flex items-center gap-2">
                        <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: c?.hex ?? '#D1D5DB' }} title={c?.label ?? 'default'} />
                        {e.summary || '—'}
                      </span>
                    </td>
                    <td className="px-3 py-2">
                      {already ? (
                        <span className="inline-flex items-center gap-1 text-xs" style={{ color: '#15803D' }}>
                          <span className="h-2 w-2 rounded-full" style={{ background: linkedVisit ? STATUS_COLORS[linkedVisit.status].solid : '#9CA3AF' }} />
                          {linkedVisit ? visitLabel(linkedVisit) : t.gcalLinked}
                        </span>
                      ) : (
                        <select className="input !py-1 text-xs" value={chosen[e.id] ?? ''} onChange={(ev) => setChosen((x) => ({ ...x, [e.id]: ev.target.value ? Number(ev.target.value) : '' }))}>
                          <option value="">{t.gcalNoMatch}</option>
                          {visits
                            .filter((v) => !v.gcal_event_id && visitStart(v) && days(visitStart(v)!, e.start) <= 30)
                            .sort((a, b) => days(visitStart(a)!, e.start) - days(visitStart(b)!, e.start))
                            .map((v) => <option key={v.id} value={v.id}>{visitLabel(v)}</option>)}
                        </select>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
